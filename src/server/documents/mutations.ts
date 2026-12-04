import { createHash, randomUUID } from "node:crypto";
import { and, eq, inArray, isNull, notInArray } from "drizzle-orm";
import {
  maxFileSize,
  maxFilesPerUpload,
  type DocumentFields,
} from "../../lib/documents";
import { getDatabase, type Transaction } from "../db/client";
import { guardHouseholdWrite } from "../billing/entitlements";
import type { KeyDateField } from "../../lib/reminders";
import {
  auditLog,
  documents,
  extractedFields,
  files,
  households,
  inboundMessages,
  people,
} from "../db/schema";
import { lockMembership, writeRoles } from "../households/access";
import { getQueueProducer, queueExtraction, queueInbound } from "../jobs/queue";
import { syncReminders, type ReminderSettings } from "../reminders/schedule";
import { getStorage } from "../storage";
import { encryptFile } from "../storage/encryption";
import { documentWhere } from "./scope";
import { InvalidUpload, sniffDocumentType } from "./validation";

type Change = { householdId: string; userId: string; ip: string | null };

export class DocumentUnavailable extends Error {}

async function audit(
  transaction: Transaction,
  change: Change,
  documentId: string,
  action: string,
) {
  await transaction.insert(auditLog).values({
    ...change,
    action,
    targetType: "document",
    targetId: documentId,
  });
}

export async function uploadDocument(
  change: Change,
  title: string,
  pages: File[],
) {
  const [documentId] = await persistUploads(change, [{ title, pages }]);
  return documentId;
}

type Incoming = { token: string; messageKey: string };
type Upload = { title: string; pages: File[] };

export async function uploadInboundDocuments(
  change: Change,
  attachments: Upload[],
  incoming: Incoming,
) {
  return persistUploads(change, attachments, incoming);
}

async function persistUploads(
  change: Change,
  uploads: Upload[],
  incoming?: Incoming,
) {
  const { householdId, userId } = change;
  for (const { pages } of uploads) {
    if (pages.length < 1 || pages.length > maxFilesPerUpload)
      throw new InvalidUpload("fileCount");
  }

  const objects: { storageKey: string; documentId: string }[] = [];
  const planned = uploads.map((input) => ({
    ...input,
    documentId: randomUUID(),
  }));
  const documentIds = planned.map(({ documentId }) => documentId);
  const database = getDatabase();
  const storage = getStorage();
  const boss = await getQueueProducer();

  try {
    return await database.transaction(async (transaction) => {
      await lockMembership(transaction, householdId, userId, writeRoles);
      await guardHouseholdWrite(transaction, householdId, {
        addBytes: uploads.reduce(
          (total, upload) =>
            total + upload.pages.reduce((bytes, page) => bytes + page.size, 0),
          0,
        ),
      });
      const [household] = await transaction
        .select({
          wrappedKey: households.wrappedDataKey,
          token: households.inboundToken,
        })
        .from(households)
        .where(eq(households.id, householdId))
        .for("share");
      let messageId: string | undefined;
      if (incoming) {
        if (household.token !== incoming.token) throw new DocumentUnavailable();
        const [message] = await transaction
          .insert(inboundMessages)
          .values({ householdId, messageKey: incoming.messageKey, documentIds })
          .onConflictDoNothing({
            target: [inboundMessages.householdId, inboundMessages.messageKey],
          })
          .returning({ id: inboundMessages.id });
        if (!message) return [];
        messageId = message.id;
      }
      for (const { documentId, title, pages } of planned) {
        await transaction
          .insert(documents)
          .values({ id: documentId, householdId, title });
        for (const [position, page] of pages.entries()) {
          if (page.size === 0 || page.size > maxFileSize)
            throw new InvalidUpload("fileSize");
          const bytes = Buffer.from(await page.arrayBuffer());
          const mimeType = await sniffDocumentType(bytes);
          const storageKey = randomUUID();
          const ciphertext = encryptFile(bytes, {
            wrappedKey: household.wrappedKey,
            householdId,
            storageKey,
          });
          objects.push({ storageKey, documentId });
          await storage.put(storageKey, ciphertext);
          await transaction.insert(files).values({
            householdId,
            documentId,
            storageKey,
            mimeType,
            position,
            pageCount: mimeType === "application/pdf" ? null : 1,
            sizeBytes: bytes.length,
            sha256: createHash("sha256").update(bytes).digest("hex"),
          });
        }
        await audit(transaction, change, documentId, "document.uploaded");
        if (!incoming)
          await queueExtraction(boss, transaction, { householdId, documentId });
      }
      if (messageId)
        await queueInbound(boss, transaction, { householdId, messageId });
      return documentIds;
    });
  } catch (error) {
    // A disconnected client can leave COMMIT's result unknown. Keep any object referenced by PostgreSQL.
    if (objects.length) {
      try {
        const rows = await database
          .select({ id: documents.id })
          .from(documents)
          .where(
            and(
              eq(documents.householdId, householdId),
              inArray(documents.id, documentIds),
            ),
          );
        const persisted = new Set(rows.map(({ id }) => id));
        await Promise.allSettled(
          objects
            .filter(({ documentId }) => !persisted.has(documentId))
            .map(({ storageKey }) => storage.delete(storageKey)),
        );
      } catch {
        console.error("An upload rollback could not be verified.");
      }
    }
    throw error;
  }
}

export async function editDocument(
  change: Change,
  documentId: string,
  fields: DocumentFields,
) {
  const { householdId, userId } = change;
  return getDatabase().transaction(async (transaction) => {
    await lockMembership(transaction, householdId, userId, writeRoles);
    await guardHouseholdWrite(transaction, householdId);
    if (fields.personId) {
      const [person] = await transaction
        .select({ id: people.id })
        .from(people)
        .where(
          and(
            eq(people.householdId, householdId),
            eq(people.id, fields.personId),
          ),
        );
      if (!person) throw new DocumentUnavailable();
    }
    const scope = documentWhere(householdId, documentId);
    const [document] = await transaction
      .select({
        status: documents.status,
        remindersEnabled: documents.remindersEnabled,
        reminderOffsets: documents.reminderOffsets,
      })
      .from(documents)
      .where(scope)
      .for("update");
    if (!document) throw new DocumentUnavailable();
    const status = document.status === "archived" ? "archived" : "active";
    const updatedAt = new Date();
    await transaction
      .update(documents)
      .set({ ...fields, status, updatedAt })
      .where(scope);
    await syncReminders(transaction, householdId, documentId, fields, document);
    if (document.status === "needs_review") {
      const pending = and(
        eq(extractedFields.householdId, householdId),
        eq(extractedFields.documentId, documentId),
        isNull(extractedFields.confirmedAt),
      );
      const suggestions = await transaction
        .select()
        .from(extractedFields)
        .where(pending);
      const kept = suggestions
        .filter(({ field, value }) => fields[field] === value)
        .map(({ id }) => id);
      await transaction
        .update(extractedFields)
        .set({ confirmedAt: updatedAt, updatedAt })
        .where(and(pending, inArray(extractedFields.id, kept)));
      await transaction
        .delete(extractedFields)
        .where(and(pending, notInArray(extractedFields.id, kept)));
    }
  });
}

export async function updateDocumentReminders(
  change: Change,
  documentId: string,
  update: ReminderSettings | { dateField: KeyDateField; date: string },
) {
  const { householdId, userId } = change;
  return getDatabase().transaction(async (transaction) => {
    await lockMembership(transaction, householdId, userId, writeRoles);
    await guardHouseholdWrite(transaction, householdId);
    const scope = documentWhere(householdId, documentId);
    const values =
      "dateField" in update ? { [update.dateField]: update.date } : update;
    const [doc] = await transaction
      .update(documents)
      .set({ ...values, updatedAt: new Date() })
      .where(scope)
      .returning({
        issueDate: documents.issueDate,
        expiryDate: documents.expiryDate,
        renewalDate: documents.renewalDate,
        remindersEnabled: documents.remindersEnabled,
        reminderOffsets: documents.reminderOffsets,
      });
    if (!doc) throw new DocumentUnavailable();
    await syncReminders(transaction, householdId, documentId, doc, doc);
  });
}

export async function changeDocumentState(
  change: Change,
  documentId: string,
  action: "archive" | "restore" | "delete",
) {
  const { householdId, userId } = change;
  await getDatabase().transaction(async (transaction) => {
    await lockMembership(transaction, householdId, userId, writeRoles);
    await guardHouseholdWrite(transaction, householdId);
    const now = new Date();
    const update =
      action === "delete"
        ? { deletedAt: now }
        : {
            status:
              action === "archive"
                ? ("archived" as const)
                : ("active" as const),
          };
    const [document] = await transaction
      .update(documents)
      .set({ ...update, updatedAt: now })
      .where(documentWhere(householdId, documentId))
      .returning({ id: documents.id });
    if (!document) throw new DocumentUnavailable();
    if (action === "delete")
      await audit(transaction, change, documentId, "document.deleted");
  });
}
