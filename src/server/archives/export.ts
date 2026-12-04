import { Readable } from "node:stream";
import { and, eq } from "drizzle-orm";
import { ZipFile } from "yazl";
import { allowedMimeTypes } from "../../lib/documents";
import {
  archiveManifest,
  mimeExtensions,
  type ArchiveManifest,
} from "../../lib/vault-archive";
import { getDatabase } from "../db/client";
import {
  auditLog,
  documents,
  extractedFields,
  files,
  households,
  people,
  reminderDeliveries,
  reminderDigests,
  reminders,
  users,
} from "../db/schema";
import { getHouseholdAccess, lockMembership } from "../households/access";
import { getStorage } from "../storage";
import { decryptFile } from "../storage/encryption";
import { ArchiveError } from "./errors";

type ArchiveActor = { householdId: string; userId: string; ip: string | null };

function portableTimes(row: { createdAt: Date; updatedAt: Date }) {
  return {
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function personFolder(name: string) {
  return (
    name
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "unassigned"
  );
}

async function snapshot(actor: ArchiveActor) {
  const { householdId, userId } = actor;
  return getDatabase().transaction(
    async (transaction) => {
      await lockMembership(transaction, householdId, userId, ["owner"]);
      const [household] = await transaction
        .select({
          name: households.name,
          wrappedKey: households.wrappedDataKey,
        })
        .from(households)
        .where(eq(households.id, householdId));
      const profiles = await transaction
        .select({
          id: people.id,
          displayName: people.displayName,
          memberEmail: users.email,
          createdAt: people.createdAt,
          updatedAt: people.updatedAt,
        })
        .from(people)
        .leftJoin(users, eq(users.id, people.userId))
        .where(eq(people.householdId, householdId))
        .orderBy(people.id);
      const records = await transaction
        .select()
        .from(documents)
        .where(eq(documents.householdId, householdId))
        .orderBy(documents.id);
      const originals = await transaction
        .select()
        .from(files)
        .where(eq(files.householdId, householdId))
        .orderBy(files.documentId, files.position);
      const suggestions = await transaction
        .select()
        .from(extractedFields)
        .where(eq(extractedFields.householdId, householdId))
        .orderBy(extractedFields.field);
      const schedules = await transaction
        .select()
        .from(reminders)
        .where(eq(reminders.householdId, householdId))
        .orderBy(reminders.dateField, reminders.offsetDays);
      const deliveries = await transaction
        .select({
          reminderId: reminderDeliveries.reminderId,
          email: users.email,
          localDay: reminderDigests.localDay,
          claimedAt: reminderDigests.createdAt,
          sentAt: reminderDigests.sentAt,
        })
        .from(reminderDeliveries)
        .innerJoin(
          reminderDigests,
          and(
            eq(reminderDigests.id, reminderDeliveries.digestId),
            eq(reminderDigests.userId, reminderDeliveries.userId),
          ),
        )
        .innerJoin(users, eq(users.id, reminderDeliveries.userId))
        .where(eq(reminderDeliveries.householdId, householdId));

      const names = new Map(
        profiles.map(({ id, displayName }) => [id, personFolder(displayName)]),
      );
      const filesByDoc = Map.groupBy(originals, ({ documentId }) => documentId);
      const fieldsByDoc = Map.groupBy(
        suggestions,
        ({ documentId }) => documentId,
      );
      const remindersByDoc = Map.groupBy(
        schedules,
        ({ documentId }) => documentId,
      );
      const deliveriesByReminder = Map.groupBy(
        deliveries,
        ({ reminderId }) => reminderId,
      );
      const objects = new Map<string, { storageKey: string; bytes: number }>();

      const manifest: ArchiveManifest = {
        version: 1,
        household: { name: household.name },
        people: profiles.map(({ id, displayName, memberEmail, ...times }) => ({
          id,
          displayName,
          memberEmail,
          ...portableTimes(times),
        })),
        documents: records.map((doc) => ({
          id: doc.id,
          personId: doc.personId,
          title: doc.title,
          category: doc.category,
          issuer: doc.issuer,
          referenceLast4: doc.referenceLast4,
          issueDate: doc.issueDate,
          expiryDate: doc.expiryDate,
          renewalDate: doc.renewalDate,
          notes: doc.notes,
          status: doc.status,
          deletedAt: doc.deletedAt?.toISOString() ?? null,
          remindersEnabled: doc.remindersEnabled,
          reminderOffsets: doc.reminderOffsets,
          ...portableTimes(doc),
          files: (filesByDoc.get(doc.id) ?? []).map((file) => {
            const mimeType = allowedMimeTypes.find(
              (type) => type === file.mimeType,
            );
            if (!mimeType) throw new ArchiveError("invalidArchive");
            const person =
              (doc.personId && names.get(doc.personId)) || "unassigned";
            const path = `documents/${person}/${doc.category}/${doc.id}/${file.position + 1}.${mimeExtensions[mimeType]}`;
            objects.set(path, {
              storageKey: file.storageKey,
              bytes: file.sizeBytes,
            });
            return {
              id: file.id,
              path,
              mimeType,
              sizeBytes: file.sizeBytes,
              sha256: file.sha256,
              position: file.position,
              pageCount: file.pageCount,
              textContent: file.textContent,
              ...portableTimes(file),
            };
          }),
          suggestions: (fieldsByDoc.get(doc.id) ?? []).map((field) => ({
            field: field.field,
            value: field.value,
            confidence: field.confidence,
            source: field.source,
            confirmedAt: field.confirmedAt?.toISOString() ?? null,
            ...portableTimes(field),
          })),
          reminders: (remindersByDoc.get(doc.id) ?? []).map((reminder) => ({
            dateField: reminder.dateField,
            offsetDays: reminder.offsetDays,
            eventDate: reminder.eventDate,
            dueAt: reminder.dueAt.toISOString(),
            sentAt: reminder.sentAt?.toISOString() ?? null,
            status: reminder.status,
            ...portableTimes(reminder),
            deliveries: (deliveriesByReminder.get(reminder.id) ?? []).map(
              (delivery) => ({
                email: delivery.email,
                localDay: delivery.localDay,
                claimedAt: delivery.claimedAt.toISOString(),
                sentAt: delivery.sentAt?.toISOString() ?? null,
              }),
            ),
          })),
        })),
      };
      await transaction.insert(auditLog).values({
        ...actor,
        action: "household.exported",
        targetType: "household",
        targetId: householdId,
      });
      return {
        manifest: archiveManifest.parse(manifest),
        objects,
        wrappedKey: household.wrappedKey,
      };
    },
    { isolationLevel: "repeatable read" },
  );
}

export async function exportArchive(actor: ArchiveActor) {
  const { manifest, objects, wrappedKey } = await snapshot(actor);
  const { householdId, userId } = actor;
  const zip = new ZipFile();
  const output = zip.outputStream;
  if (!(output instanceof Readable))
    throw new Error("The ZIP output is unavailable.");
  zip.addBuffer(Buffer.from(JSON.stringify(manifest)), "vault.json");
  for (const [path, { storageKey, bytes }] of objects) {
    zip.addReadStreamLazy(
      path,
      { compress: false, size: bytes },
      (callback) => {
        void (async () => {
          const access = await getHouseholdAccess(householdId, userId);
          if (access?.role !== "owner") throw new ArchiveError("forbidden");
          const ciphertext = await getStorage().get(storageKey);
          const data = decryptFile(ciphertext, {
            householdId,
            storageKey,
            wrappedKey,
          });
          callback(null, Readable.from([data], { objectMode: false }));
        })().catch(() =>
          callback(
            new Error("An archive file could not be read."),
            Readable.from([]),
          ),
        );
      },
    );
  }
  zip.on("error", () =>
    output.destroy(new Error("The archive could not be exported.")),
  );
  zip.end();
  return Readable.toWeb(output) as ReadableStream<Uint8Array>;
}
