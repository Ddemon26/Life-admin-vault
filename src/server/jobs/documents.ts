import { and, eq, lte } from "drizzle-orm";
import { getDatabase } from "../db/client";
import { documents, files, households } from "../db/schema";
import { documentWhere, filesWhere } from "../documents/scope";
import { readPdfText } from "../extraction/pdf";
import { getStorage } from "../storage";
import { decryptFile } from "../storage/encryption";
import type { ExtractJob } from "./queue";

export async function indexDocument({ householdId, documentId }: ExtractJob) {
  const database = getDatabase();
  const [document] = await database
    .select({ wrappedKey: households.wrappedDataKey })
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

  for (const file of pages) {
    if (file.mimeType !== "application/pdf") continue;
    const data = decryptFile(await getStorage().get(file.storageKey), {
      ...file,
      householdId,
      wrappedKey: document.wrappedKey,
    });
    let content: Awaited<ReturnType<typeof readPdfText>>;
    try {
      content = await readPdfText(data);
    } catch {
      // An unreadable text layer still permits a manual title and dates.
      continue;
    }
    await database
      .update(files)
      .set({
        pageCount: content.pageCount,
        textContent: content.pages
          .join("\n\n")
          .replaceAll("\0", "")
          .slice(0, 200_000),
        updatedAt: new Date(),
      })
      .where(and(filesWhere(householdId, documentId), eq(files.id, file.id)));
  }

  await database
    .update(documents)
    .set({ status: "needs_review", updatedAt: new Date() })
    .where(
      and(
        documentWhere(householdId, documentId),
        eq(documents.status, "processing"),
      ),
    );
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
