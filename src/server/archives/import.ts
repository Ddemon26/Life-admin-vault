import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { ArchiveManifest } from "../../lib/vault-archive";
import { getDatabase, type Transaction } from "../db/client";
import { guardHouseholdWrite } from "../billing/entitlements";
import {
  auditLog,
  documents,
  extractedFields,
  files,
  householdMembers,
  households,
  people,
  reminderDeliveries,
  reminderDigests,
  reminders,
  users,
} from "../db/schema";
import { lockMembership } from "../households/access";
import { getQueueProducer, queueExtraction } from "../jobs/queue";
import { getStorage } from "../storage";
import { encryptFile } from "../storage/encryption";
import { ArchiveError } from "./errors";
import { openArchive } from "./read";

type ImportActor = { householdId: string; userId: string; ip: string | null };
type ArchivedDocument = ArchiveManifest["documents"][number];

function restoredTimes(row: { createdAt: string; updatedAt: string }) {
  return {
    createdAt: new Date(row.createdAt),
    updatedAt: new Date(row.updatedAt),
  };
}

function restoreDate(value: string | null) {
  return value ? new Date(value) : null;
}

async function requireEmpty(transaction: Transaction, householdId: string) {
  const [doc] = await transaction
    .select({ id: documents.id })
    .from(documents)
    .where(eq(documents.householdId, householdId))
    .limit(1);
  const [person] = await transaction
    .select({ id: people.id })
    .from(people)
    .where(eq(people.householdId, householdId))
    .limit(1);
  if (doc || person) throw new ArchiveError("householdNotEmpty");
}

export async function verifyImportTarget(householdId: string, userId: string) {
  await getDatabase().transaction(async (transaction) => {
    await lockMembership(transaction, householdId, userId, ["owner"]);
    await guardHouseholdWrite(transaction, householdId);
    await requireEmpty(transaction, householdId);
  });
}

async function restoreReminders(
  transaction: Transaction,
  householdId: string,
  documentId: string,
  rows: ArchivedDocument["reminders"],
  memberIds: Map<string, string>,
) {
  for (const { deliveries, ...reminder } of rows) {
    const [restored] = await transaction
      .insert(reminders)
      .values({
        ...reminder,
        householdId,
        documentId,
        dueAt: new Date(reminder.dueAt),
        sentAt: restoreDate(reminder.sentAt),
        ...restoredTimes(reminder),
      })
      .returning({ id: reminders.id });
    for (const delivery of deliveries) {
      const userId = memberIds.get(delivery.email);
      if (!userId) continue;
      await transaction
        .insert(reminderDigests)
        .values({
          userId,
          localDay: delivery.localDay,
          sentAt: restoreDate(delivery.sentAt),
          createdAt: new Date(delivery.claimedAt),
          updatedAt: new Date(delivery.sentAt ?? delivery.claimedAt),
        })
        .onConflictDoNothing({
          target: [reminderDigests.userId, reminderDigests.localDay],
        });
      const [digest] = await transaction
        .select({ id: reminderDigests.id })
        .from(reminderDigests)
        .where(
          and(
            eq(reminderDigests.userId, userId),
            eq(reminderDigests.localDay, delivery.localDay),
          ),
        );
      await transaction
        .insert(reminderDeliveries)
        .values({
          householdId,
          reminderId: restored.id,
          userId,
          digestId: digest.id,
        })
        .onConflictDoNothing({
          target: [
            reminderDeliveries.householdId,
            reminderDeliveries.reminderId,
            reminderDeliveries.userId,
          ],
        });
    }
  }
}

export async function importArchive(
  actor: ImportActor,
  body: ReadableStream<Uint8Array>,
  signal?: AbortSignal,
) {
  const { householdId, userId } = actor;
  await verifyImportTarget(householdId, userId);
  const archive = await openArchive(body, signal);
  const storage = getStorage();
  const database = getDatabase();
  const objects: string[] = [];
  const auditId = randomUUID();

  try {
    const boss = archive.manifest.documents.some(
      (doc) => doc.status === "processing" && !doc.deletedAt,
    )
      ? await getQueueProducer()
      : undefined;
    return await database.transaction(async (transaction) => {
      await lockMembership(transaction, householdId, userId, ["owner"]);
      const bytes = archive.manifest.documents.reduce(
        (total, doc) =>
          total + doc.files.reduce((sum, file) => sum + file.sizeBytes, 0),
        0,
      );
      await guardHouseholdWrite(transaction, householdId, { addBytes: bytes });
      const [household] = await transaction
        .select({ wrappedKey: households.wrappedDataKey })
        .from(households)
        .where(eq(households.id, householdId))
        .for("update");
      await requireEmpty(transaction, householdId);
      const members = await transaction
        .select({ userId: users.id, email: users.email })
        .from(householdMembers)
        .innerJoin(users, eq(householdMembers.userId, users.id))
        .where(
          and(
            eq(householdMembers.householdId, householdId),
            eq(users.emailVerified, true),
          ),
        );
      const memberIds = new Map(
        members.map(({ userId, email }) => [email, userId]),
      );
      const personIds = new Map<string, string>();
      for (const person of archive.manifest.people) {
        const id = randomUUID();
        personIds.set(person.id, id);
        await transaction.insert(people).values({
          id,
          householdId,
          displayName: person.displayName,
          userId: person.memberEmail
            ? (memberIds.get(person.memberEmail) ?? null)
            : null,
          ...restoredTimes(person),
        });
      }

      for (const {
        files: originals,
        suggestions,
        reminders: archivedReminders,
        ...doc
      } of archive.manifest.documents) {
        signal?.throwIfAborted();
        const documentId = randomUUID();
        await transaction.insert(documents).values({
          ...doc,
          id: documentId,
          householdId,
          personId: doc.personId ? (personIds.get(doc.personId) ?? null) : null,
          deletedAt: restoreDate(doc.deletedAt),
          ...restoredTimes(doc),
        });
        for (const original of originals) {
          const bytes = await archive.read(original);
          const storageKey = randomUUID();
          const ciphertext = encryptFile(bytes, {
            householdId,
            storageKey,
            wrappedKey: household.wrappedKey,
          });
          objects.push(storageKey);
          await storage.put(storageKey, ciphertext);
          await transaction.insert(files).values({
            householdId,
            documentId,
            storageKey,
            mimeType: original.mimeType,
            sizeBytes: original.sizeBytes,
            sha256: original.sha256,
            position: original.position,
            pageCount: original.pageCount,
            textContent: original.textContent,
            ...restoredTimes(original),
          });
        }
        if (suggestions.length)
          await transaction.insert(extractedFields).values(
            suggestions.map((field) => ({
              ...field,
              householdId,
              documentId,
              value:
                field.field === "personId"
                  ? personIds.get(field.value)!
                  : field.value,
              confirmedAt: restoreDate(field.confirmedAt),
              ...restoredTimes(field),
            })),
          );
        await restoreReminders(
          transaction,
          householdId,
          documentId,
          archivedReminders,
          memberIds,
        );
        if (boss && doc.status === "processing" && !doc.deletedAt)
          await queueExtraction(boss, transaction, { householdId, documentId });
      }
      signal?.throwIfAborted();
      await transaction
        .update(households)
        .set({ name: archive.manifest.household.name, updatedAt: new Date() })
        .where(eq(households.id, householdId));
      await transaction.insert(auditLog).values({
        ...actor,
        id: auditId,
        action: "household.imported",
        targetType: "household",
        targetId: householdId,
      });
      return archive.manifest.documents.length;
    });
  } catch (error) {
    if (objects.length) {
      try {
        const [committed] = await database
          .select({ id: auditLog.id })
          .from(auditLog)
          .where(
            and(
              eq(auditLog.householdId, householdId),
              eq(auditLog.id, auditId),
            ),
          );
        if (!committed)
          await Promise.allSettled(objects.map((key) => storage.delete(key)));
      } catch {
        console.error("An archive rollback could not be verified.");
      }
    }
    throw error;
  } finally {
    await archive.close();
  }
}
