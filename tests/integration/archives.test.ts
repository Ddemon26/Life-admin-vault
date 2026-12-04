import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { exportArchive } from "@/server/archives/export";
import { importArchive } from "@/server/archives/import";
import { openArchive } from "@/server/archives/read";
import { getDatabase } from "@/server/db/client";
import {
  auditLog,
  documents,
  extractedFields,
  files,
  householdMembers,
  households,
  people,
  users,
} from "@/server/db/schema";
import { editDocument, uploadDocument } from "@/server/documents/mutations";
import { readDocumentFile } from "@/server/documents/queries";
import { provisionHousehold } from "@/server/households/queries";
import { indexDocument } from "@/server/jobs/documents";
import { getQueueProducer } from "@/server/jobs/queue";
import { samplePng } from "../fixtures/sample-image";
import { samplePdf } from "../fixtures/sample-pdf";

let storagePath: string;

beforeAll(async () => {
  if (!process.env.TEST_DATABASE_URL)
    throw new Error(
      "Set TEST_DATABASE_URL to a dedicated PostgreSQL test database.",
    );
  storagePath = await mkdtemp(join(tmpdir(), "life-vault-archive-test-"));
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

async function seedOwner(name: string) {
  return getDatabase().transaction(async (transaction) => {
    const [user] = await transaction
      .insert(users)
      .values({
        name,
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

it("round trips original bytes, every document field, profiles, suggestions, and reminders", async () => {
  const source = await seedOwner("Source");
  const target = await seedOwner("Destination");
  const database = getDatabase();
  await database.insert(householdMembers).values({
    householdId: target.householdId,
    userId: source.userId,
    role: "adult",
  });
  const [profile] = await database
    .insert(people)
    .values({
      householdId: source.householdId,
      displayName: "Alex Person",
      userId: source.userId,
    })
    .returning();
  const pdf = samplePdf(["Synthetic Passport", "Date of expiry 2033-01-01"]);
  const docId = await uploadDocument(source, "Original title", [
    new File([pdf], "page.pdf"),
    new File([samplePng], "photo.png"),
  ]);
  await indexDocument({ householdId: source.householdId, documentId: docId });
  await editDocument(source, docId, {
    title: "Reviewed passport",
    category: "identity",
    personId: profile.id,
    issuer: "Sample authority",
    referenceLast4: "1234",
    issueDate: "2029-11-11",
    expiryDate: "2033-01-01",
    renewalDate: "2032-12-01",
    notes: "Private test notes",
  });
  await database.insert(extractedFields).values({
    householdId: source.householdId,
    documentId: docId,
    field: "personId",
    value: profile.id,
    confidence: 0.82,
    source: "rules",
    confirmedAt: new Date("2026-09-10T00:00:00Z"),
  });
  const sourceZip = await new Response(
    await exportArchive(source),
  ).arrayBuffer();
  const reference = await openArchive(new Response(sourceZip).body!);
  const referenceManifest = reference.manifest;
  await reference.close();
  expect(referenceManifest.documents[0].files[0].path).toMatch(
    /^documents\/alex-person\/identity\//,
  );

  await expect(
    exportArchive({ ...source, householdId: target.householdId }),
  ).rejects.toMatchObject({ reason: "forbidden" });
  expect(await importArchive(target, new Response(sourceZip).body!)).toBe(1);
  await expect(
    importArchive(target, new Response(sourceZip).body!),
  ).rejects.toMatchObject({ reason: "householdNotEmpty" });
  const restoredZip = await exportArchive(target);
  const restored = await openArchive(restoredZip);
  try {
    expect(restored.manifest.household).toEqual(referenceManifest.household);
    expect(
      restored.manifest.people.map(({ id, ...person }) => ({
        ...person,
        id: Boolean(id),
      })),
    ).toEqual(
      referenceManifest.people.map(({ id, ...person }) => ({
        ...person,
        id: Boolean(id),
      })),
    );
    const restoredDoc = restored.manifest.documents[0];
    const sourceDoc = referenceManifest.documents[0];
    function portableFields({
      id,
      personId,
      files,
      suggestions,
      ...fields
    }: typeof sourceDoc) {
      return {
        ...fields,
        id: Boolean(id),
        personId: Boolean(personId),
        files: files.map(({ id, path, ...file }) => ({
          ...file,
          id: Boolean(id),
          extension: path.split(".").at(-1),
        })),
        suggestions: suggestions.map((item) =>
          item.field === "personId"
            ? { ...item, value: "linked profile" }
            : item,
        ),
      };
    }
    expect(portableFields(restoredDoc)).toEqual(portableFields(sourceDoc));
    expect(restoredDoc.personId).toBe(restored.manifest.people[0].id);
    expect(
      restoredDoc.suggestions.find(({ field }) => field === "personId")?.value,
    ).toBe(restoredDoc.personId);
    expect(await restored.read(restoredDoc.files[0])).toEqual(pdf);
    expect(await restored.read(restoredDoc.files[1])).toEqual(samplePng);
  } finally {
    await restored.close();
  }
  const [restoredRow] = await database
    .select()
    .from(documents)
    .where(eq(documents.householdId, target.householdId));
  const restoredFiles = await database
    .select()
    .from(files)
    .where(eq(files.householdId, target.householdId))
    .orderBy(files.position);
  const sourceFiles = await database
    .select()
    .from(files)
    .where(eq(files.householdId, source.householdId))
    .orderBy(files.position);
  expect(restoredFiles[0].storageKey).not.toBe(sourceFiles[0].storageKey);
  expect(
    (
      await readDocumentFile(
        target,
        restoredRow.id,
        restoredFiles[0].id,
        true,
        null,
      )
    )?.bytes,
  ).toEqual(pdf);
  const audit = await database
    .select({ action: auditLog.action })
    .from(auditLog)
    .where(eq(auditLog.householdId, target.householdId));
  expect(audit.map(({ action }) => action)).toContain("household.imported");
});

it("rejects malformed archives without creating records", async () => {
  const owner = await seedOwner("Empty");
  await expect(
    importArchive(owner, new Response("invalid archive").body!),
  ).rejects.toMatchObject({ reason: "invalidArchive" });
  expect(
    await getDatabase()
      .select()
      .from(documents)
      .where(eq(documents.householdId, owner.householdId)),
  ).toEqual([]);
});
