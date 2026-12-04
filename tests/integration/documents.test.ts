import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { documentFilters } from "@/lib/documents";
import { getDatabase } from "@/server/db/client";
import {
  auditLog,
  documents,
  files,
  households,
  users,
} from "@/server/db/schema";
import {
  changeDocumentState,
  uploadDocument,
} from "@/server/documents/mutations";
import {
  browseDocuments,
  getDocumentDetails,
  readDocumentFile,
} from "@/server/documents/queries";
import { provisionHousehold } from "@/server/households/queries";
import { indexDocument, purgeDeletedDocuments } from "@/server/jobs/documents";
import { getQueueProducer } from "@/server/jobs/queue";
import { getStorage } from "@/server/storage";
import { samplePng } from "../fixtures/sample-image";
import { samplePdf } from "../fixtures/sample-pdf";

let storagePath: string;

beforeAll(async () => {
  if (!process.env.TEST_DATABASE_URL)
    throw new Error(
      "Set TEST_DATABASE_URL to a dedicated PostgreSQL test database.",
    );
  storagePath = await mkdtemp(join(tmpdir(), "life-vault-documents-"));
  vi.stubEnv("DATABASE_URL", process.env.TEST_DATABASE_URL);
  vi.stubEnv("APP_URL", "http://localhost:3000");
  vi.stubEnv("AUTH_SECRET", "test-only-secret-01234567890123456");
  vi.stubEnv("ENCRYPTION_KEY", "00".repeat(32));
  vi.stubEnv("STORAGE_DRIVER", "local");
  vi.stubEnv("STORAGE_PATH", storagePath);
  vi.stubEnv("SMTP_URL", "smtp://localhost:1025");
  vi.stubEnv("EMAIL_FROM", "vault@example.test");
  execFileSync(process.execPath, [
    "--import",
    "tsx",
    "src/server/db/migrate.ts",
  ]);
});

afterAll(async () => {
  if (storagePath) {
    const boss = await getQueueProducer();
    await boss.stop();
    await rm(storagePath, { recursive: true, force: true });
  }
  vi.unstubAllEnvs();
});

async function seedOwner() {
  return getDatabase().transaction(async (transaction) => {
    const [user] = await transaction
      .insert(users)
      .values({
        name: "Test owner",
        email: `${randomUUID()}@example.test`,
        emailVerified: true,
      })
      .returning();
    await provisionHousehold(transaction, user);
    const [household] = await transaction
      .select({ id: households.id })
      .from(households)
      .where(eq(households.primaryUserId, user.id));
    return { userId: user.id, householdId: household.id, ip: null };
  });
}

it("stores authenticated ciphertext, scopes document reads, and purges after the retention period", async () => {
  const actor = await seedOwner();
  const outsider = await seedOwner();
  const pdf = samplePdf(["Synthetic renewal document", "Quartz test term"]);
  const before = await readdir(storagePath);
  const pages = [
    new File([pdf], "upload.txt"),
    new File([samplePng], "photo.jpg"),
  ];
  const id = await uploadDocument(actor, "Test lease", pages);
  const database = getDatabase();
  const fileRows = await database
    .select()
    .from(files)
    .where(
      and(eq(files.householdId, actor.householdId), eq(files.documentId, id)),
    )
    .orderBy(files.position);
  expect(fileRows.map((file) => file.mimeType)).toEqual([
    "application/pdf",
    "image/png",
  ]);
  for (const file of fileRows) {
    const stored = await getStorage().get(file.storageKey);
    expect(stored[0]).toBe(1);
    expect(stored.includes(Buffer.from("%PDF"))).toBe(false);
    expect(stored.includes(samplePng)).toBe(false);
  }

  expect(
    await getDocumentDetails(
      { ...outsider, householdId: actor.householdId },
      id,
      null,
    ),
  ).toBeNull();
  expect(
    await readDocumentFile(
      { ...outsider, householdId: actor.householdId },
      id,
      fileRows[0].id,
      true,
      null,
    ),
  ).toBeNull();
  expect(
    (await readDocumentFile(actor, id, fileRows[0].id, true, null))?.bytes,
  ).toEqual(pdf);
  await indexDocument({ householdId: actor.householdId, documentId: id });
  const filters = documentFilters.parse({ search: "quartz" });
  expect(
    (await browseDocuments(actor, filters, 1))?.documents.map((row) => row.id),
  ).toEqual([id]);
  expect((await browseDocuments(outsider, filters, 1))?.documents).toEqual([]);

  await changeDocumentState(actor, id, "archive");
  expect((await getDocumentDetails(actor, id, null))?.document.status).toBe(
    "archived",
  );
  await changeDocumentState(actor, id, "restore");
  expect((await getDocumentDetails(actor, id, null))?.document.status).toBe(
    "active",
  );
  await changeDocumentState(actor, id, "delete");
  expect(await getDocumentDetails(actor, id, null)).toBeNull();
  await purgeDeletedDocuments();
  expect(await getStorage().get(fileRows[0].storageKey)).toBeDefined();
  await database
    .update(documents)
    .set({ deletedAt: new Date(Date.now() - 31 * 86_400_000) })
    .where(
      and(eq(documents.householdId, actor.householdId), eq(documents.id, id)),
    );
  await purgeDeletedDocuments();
  expect(await readdir(storagePath)).toEqual(before);
  const events = await database
    .select({ action: auditLog.action })
    .from(auditLog)
    .where(eq(auditLog.householdId, actor.householdId));
  expect(events.map(({ action }) => action)).toEqual(
    expect.arrayContaining([
      "document.uploaded",
      "document.downloaded",
      "document.viewed",
      "document.deleted",
    ]),
  );
});

it("rolls back the entire upload when a later file has an unsupported signature", async () => {
  const actor = await seedOwner();
  const before = await readdir(storagePath);
  await expect(
    uploadDocument(actor, "Bad second file", [
      new File([samplePng], "picture.png"),
      new File(["not an image"], "bad.png"),
    ]),
  ).rejects.toMatchObject({ reason: "fileType" });
  expect(await readdir(storagePath)).toEqual(before);
  expect(
    (await browseDocuments(actor, documentFilters.parse({}), 1))?.documents,
  ).toEqual([]);
});
