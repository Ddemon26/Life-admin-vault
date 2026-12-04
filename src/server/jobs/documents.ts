import { and, eq, lte } from "drizzle-orm";
import { getRuntimeConfig } from "../config";
import { getDatabase } from "../db/client";
import {
  documents,
  extractedFields,
  files,
  households,
  people,
} from "../db/schema";
import { documentWhere, filesWhere } from "../documents/scope";
import { getSuggestions, readFileLayers } from "../extraction/pipeline";
import type { TextLayer } from "../extraction/rules";
import { getStorage } from "../storage";
import { decryptFile } from "../storage/encryption";
import type { ExtractJob } from "./queue";

export async function indexDocument({ householdId, documentId }: ExtractJob) {
  const database = getDatabase();
  const [document] = await database
    .select({ wrappedKey: households.wrappedDataKey, status: documents.status })
    .from(documents)
    .innerJoin(households, eq(households.id, documents.householdId))
    .where(documentWhere(householdId, documentId));
  if (!document) return;

  const pages = await database
    .select({
      id: files.id,
      mimeType: files.mimeType,
      storageKey: files.storageKey,
    })
    .from(files)
    .where(filesWhere(householdId, documentId))
    .orderBy(files.position);

  const layers: TextLayer[] = [];
  const deadline = Date.now() + 90_000;
  for (const file of pages) {
    const content = await getStorage()
      .get(file.storageKey)
      .then((encrypted) =>
        decryptFile(encrypted, {
          ...file,
          householdId,
          wrappedKey: document.wrappedKey,
        }),
      )
      .then((data) => readFileLayers(data, file.mimeType, deadline))
      .catch(() => null);
    if (!content) continue;
    const cleaned = content.layers.map(({ text, source }) => ({
      text: text.replaceAll("\0", ""),
      source,
    }));
    layers.push(...cleaned);
    await database
      .update(files)
      .set({
        pageCount: content.pageCount ?? undefined,
        textContent:
          cleaned
            .map(({ text }) => text)
            .join("\n\n")
            .slice(0, 200_000) || undefined,
        updatedAt: new Date(),
      })
      .where(and(filesWhere(householdId, documentId), eq(files.id, file.id)));
  }

  if (document.status !== "processing") return;
  const profiles = await database
    .select({ id: people.id, name: people.displayName })
    .from(people)
    .where(eq(people.householdId, householdId));
  const suggestions = await getSuggestions(
    getRuntimeConfig(),
    layers,
    profiles,
  );

  await database.transaction(async (transaction) => {
    const scope = and(
      documentWhere(householdId, documentId),
      eq(documents.status, "processing"),
    );
    const [updated] = await transaction
      .update(documents)
      .set({ status: "needs_review", updatedAt: new Date() })
      .where(scope)
      .returning({ id: documents.id });
    if (updated && suggestions.length) {
      await transaction.insert(extractedFields).values(
        suggestions.map((suggestion) => ({
          ...suggestion,
          householdId,
          documentId,
        })),
      );
    }
  });
}

export async function purgeDeletedDocuments() {
  const database = getDatabase();
  const cutoff = new Date(Date.now() - 30 * 86_400_000);
  const stale = await database
    .select({ id: documents.id, householdId: documents.householdId })
    .from(documents)
    .where(lte(documents.deletedAt, cutoff))
    .orderBy(documents.deletedAt)
    .limit(100);

  for (const { id, householdId } of stale) {
    await database.transaction(async (transaction) => {
      const scope = and(
        eq(documents.householdId, householdId),
        eq(documents.id, id),
        lte(documents.deletedAt, cutoff),
      );
      const [current] = await transaction
        .select({ id: documents.id })
        .from(documents)
        .where(scope)
        .for("update");
      if (!current) return;
      const objects = await transaction
        .select({ storageKey: files.storageKey })
        .from(files)
        .where(filesWhere(householdId, id));
      for (const { storageKey } of objects)
        await getStorage().delete(storageKey);
      await transaction.delete(documents).where(scope);
    });
  }
}
