import { execFileSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { POST } from "@/app/api/inbound/route";
import { getDatabase } from "@/server/db/client";
import {
  documents,
  households,
  inboundMessages,
  users,
} from "@/server/db/schema";
import { provisionHousehold } from "@/server/households/queries";
import { replaceInboundToken } from "@/server/inbound/access";
import { forwardInboundAttachments } from "@/server/jobs/inbound";
import { getQueueProducer } from "@/server/jobs/queue";
import { samplePng } from "../fixtures/sample-image";
import { samplePdf } from "../fixtures/sample-pdf";

const secret = "test-only-inbound-webhook-secret-123456789";
let storagePath: string;

beforeAll(async () => {
  if (!process.env.TEST_DATABASE_URL)
    throw new Error(
      "Set TEST_DATABASE_URL to a dedicated PostgreSQL test database.",
    );
  storagePath = await mkdtemp(join(tmpdir(), "life-vault-inbound-"));
  vi.stubEnv("DATABASE_URL", process.env.TEST_DATABASE_URL);
  vi.stubEnv("APP_URL", "http://localhost:3000");
  vi.stubEnv("AUTH_SECRET", "test-only-secret-01234567890123456");
  vi.stubEnv("ENCRYPTION_KEY", "00".repeat(32));
  vi.stubEnv("STORAGE_DRIVER", "local");
  vi.stubEnv("STORAGE_PATH", storagePath);
  vi.stubEnv("SMTP_URL", "smtp://localhost:1025");
  vi.stubEnv("EMAIL_FROM", "vault@example.test");
  vi.stubEnv("INBOUND_EMAIL_DOMAIN", "inbox.example.test");
  vi.stubEnv("INBOUND_WEBHOOK_SECRET", secret);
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

function signDelivery(data: object, key = secret, age = 0) {
  const body = JSON.stringify(data);
  const timestamp = String(Math.floor(Date.now() / 1_000) - age);
  const signature = createHmac("sha256", key)
    .update(`${timestamp}.${body}`)
    .digest("hex");
  return new Request("http://localhost:3000/api/inbound", {
    method: "POST",
    body,
    headers: {
      "Content-Type": "application/json",
      "X-Life-Vault-Timestamp": timestamp,
      "X-Life-Vault-Signature": `sha256=${signature}`,
      "X-Forwarded-For": "192.0.2.10",
    },
  });
}

async function seedOwner() {
  return getDatabase().transaction(async (transaction) => {
    const [user] = await transaction
      .insert(users)
      .values({
        name: "Synthetic sender",
        email: `${randomUUID()}@example.test`,
        emailVerified: true,
      })
      .returning();
    await provisionHousehold(transaction, user);
    const [household] = await transaction
      .select({ id: households.id, token: households.inboundToken })
      .from(households)
      .where(eq(households.primaryUserId, user.id));
    return { user, household };
  });
}

it("accepts valid mail atomically, deduplicates retries and queues every attachment once", async () => {
  const { user, household } = await seedOwner();
  const payload = {
    messageId: randomUUID(),
    from: user.email,
    to: `${household.token}@inbox.example.test`,
    subject: "Renewed policy",
    attachments: [samplePdf(["Synthetic inbound policy"]), samplePng].map(
      (file) => ({ content: file.toString("base64") }),
    ),
  };
  const delivery = await POST(signDelivery(payload));
  expect(delivery.status).toBe(202);
  expect(await delivery.json()).toEqual({ accepted: 2, duplicate: false });
  expect(await (await POST(signDelivery(payload))).json()).toEqual({
    accepted: 0,
    duplicate: true,
  });
  const database = getDatabase();
  const rows = await database
    .select()
    .from(documents)
    .where(eq(documents.householdId, household.id));
  expect(rows.map(({ title }) => title).sort()).toEqual([
    "Renewed policy (1)",
    "Renewed policy (2)",
  ]);
  const [receipt] = await database
    .select()
    .from(inboundMessages)
    .where(eq(inboundMessages.householdId, household.id));
  const boss = await getQueueProducer();
  const job = { householdId: household.id, messageId: receipt.id };
  await forwardInboundAttachments(boss, job);
  await forwardInboundAttachments(boss, job);
  const queued = await database.execute(
    sql`select count(*)::int as count from pgboss.job where name = 'extract' and data->>'householdId' = ${household.id}`,
  );
  expect(queued.rows[0].count).toBe(2);
});

it("rejects bad signatures, stale requests, unknown senders and old forwarding addresses", async () => {
  const { user, household } = await seedOwner();
  const payload = {
    messageId: randomUUID(),
    from: user.email,
    to: `${household.token}@inbox.example.test`,
    attachments: [{ content: samplePng.toString("base64") }],
  };
  expect((await POST(signDelivery(payload, "wrong-secret"))).status).toBe(401);
  expect((await POST(signDelivery(payload, secret, 301))).status).toBe(401);
  expect(
    (await POST(signDelivery({ ...payload, from: "unknown@example.test" })))
      .status,
  ).toBe(403);
  const invalid = {
    ...payload,
    attachments: [
      ...payload.attachments,
      { content: Buffer.from("invalid image").toString("base64") },
    ],
  };
  expect((await POST(signDelivery(invalid))).status).toBe(422);
  await replaceInboundToken(household.id, user.id);
  expect((await POST(signDelivery(payload))).status).toBe(403);
  expect(
    await getDatabase()
      .select()
      .from(documents)
      .where(eq(documents.householdId, household.id)),
  ).toEqual([]);
  expect(
    await getDatabase()
      .select()
      .from(inboundMessages)
      .where(eq(inboundMessages.householdId, household.id)),
  ).toEqual([]);
});
