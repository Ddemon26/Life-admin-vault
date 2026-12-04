import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import ICAL from "ical.js";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { getDatabase, type Transaction } from "@/server/db/client";
import {
  documents,
  householdMembers,
  households,
  reminders,
  users,
} from "@/server/db/schema";
import { updateDocumentReminders } from "@/server/documents/mutations";
import { provisionHousehold } from "@/server/households/queries";
import {
  editCalendarFeed,
  getCalendar,
  getCalendarToken,
} from "@/server/reminders/calendar";
import { sendDueReminders } from "@/server/reminders/digest";
import {
  editReminderPreferences,
  syncReminders,
} from "@/server/reminders/schedule";

beforeAll(() => {
  if (!process.env.TEST_DATABASE_URL)
    throw new Error(
      "Set TEST_DATABASE_URL to a dedicated PostgreSQL test database.",
    );
  vi.stubEnv("DATABASE_URL", process.env.TEST_DATABASE_URL);
  vi.stubEnv("APP_URL", "http://localhost:3000");
  vi.stubEnv("AUTH_SECRET", "test-only-secret-01234567890123456");
  vi.stubEnv("ENCRYPTION_KEY", "00".repeat(32));
  vi.stubEnv("STORAGE_DRIVER", "local");
  vi.stubEnv("STORAGE_PATH", "./storage");
  vi.stubEnv("SMTP_URL", "smtp://localhost:1025");
  vi.stubEnv("EMAIL_FROM", "vault@example.test");
  execFileSync(process.execPath, [
    "--import",
    "tsx",
    "src/server/db/migrate.ts",
  ]);
});

afterAll(() => vi.unstubAllEnvs());

async function seedOwner() {
  return getDatabase().transaction(async (transaction) => {
    const [user] = await transaction
      .insert(users)
      .values({
        name: "Reminder Owner",
        email: `${randomUUID()}@example.test`,
        emailVerified: true,
      })
      .returning();
    await provisionHousehold(transaction, user);
    const [household] = await transaction
      .select({ id: households.id })
      .from(households)
      .where(eq(households.primaryUserId, user.id));
    return {
      userId: user.id,
      email: user.email,
      householdId: household.id,
      ip: null,
    };
  });
}

async function fixture(
  transaction: Transaction,
  householdId: string,
  title: string,
  overrides: Partial<typeof documents.$inferInsert> = {},
) {
  const [doc] = await transaction
    .insert(documents)
    .values({
      householdId,
      title,
      status: "active",
      expiryDate: "2030-01-17",
      ...overrides,
    })
    .returning();
  await syncReminders(transaction, householdId, doc.id, doc, doc);
  return doc.id;
}

it("sends one local-hour digest across households and skips archived and deleted documents", async () => {
  const owner = await seedOwner();
  const other = await seedOwner();
  await editReminderPreferences(owner.userId, {
    emailEnabled: true,
    digestHour: 9,
    timezone: "America/Los_Angeles",
  });
  await editReminderPreferences(other.userId, {
    emailEnabled: false,
    digestHour: 9,
    timezone: "America/Los_Angeles",
  });
  const database = getDatabase();
  const id = await database.transaction(async (transaction) => {
    await transaction.insert(householdMembers).values({
      householdId: other.householdId,
      userId: owner.userId,
      role: "adult",
    });
    const id = await fixture(transaction, owner.householdId, "Family passport");
    await fixture(transaction, other.householdId, "Second household policy");
    await fixture(transaction, owner.householdId, "Archived insurance", {
      status: "archived",
    });
    await fixture(transaction, owner.householdId, "Deleted agreement", {
      deletedAt: new Date("2030-01-01T00:00:00Z"),
    });
    await fixture(transaction, owner.householdId, "Disabled reminders", {
      remindersEnabled: false,
    });
    return id;
  });
  const scope = and(
    eq(reminders.householdId, owner.householdId),
    eq(reminders.documentId, id),
  );
  const scheduled = await database.select().from(reminders).where(scope);
  expect(
    scheduled.map(({ offsetDays }) => offsetDays).sort((a, b) => a - b),
  ).toEqual([7, 30, 90]);
  const send = vi
    .fn<(to: string, subject: string, body: string) => Promise<void>>()
    .mockResolvedValue(undefined);
  await sendDueReminders(new Date("2030-01-10T16:00:00Z"), send);
  expect(send).not.toHaveBeenCalled();

  const due = new Date("2030-01-10T17:00:00Z");
  await Promise.all([sendDueReminders(due, send), sendDueReminders(due, send)]);
  expect(send).toHaveBeenCalledTimes(1);
  const [recipient, subject, body] = send.mock.calls[0];
  expect(recipient).toBe(owner.email);
  expect(subject).toBe("Your Life Vault reminders");
  expect(body).toContain("Second household policy");
  expect(body.match(/Family passport/g)).toHaveLength(1);
  expect(body).toContain("Mark renewed");
  expect(body).not.toMatch(
    /Archived insurance|Deleted agreement|Disabled reminders/,
  );
  await sendDueReminders(new Date("2030-01-11T17:00:00Z"), send);
  expect(send).toHaveBeenCalledTimes(1);

  await updateDocumentReminders(owner, id, {
    dateField: "expiryDate",
    date: "2030-03-25",
  });
  await updateDocumentReminders(owner, id, {
    remindersEnabled: true,
    reminderOffsets: [14, 2],
  });
  const updated = await database.select().from(reminders).where(scope);
  expect(
    updated.map(({ dueAt }) => dueAt.toISOString().slice(0, 10)).sort(),
  ).toEqual(["2030-03-11", "2030-03-23"]);
  await updateDocumentReminders(owner, id, {
    remindersEnabled: false,
    reminderOffsets: [14, 2],
  });
  expect(await database.select().from(reminders).where(scope)).toEqual([]);
});

it("limits subscriptions to one household and invalidates revoked calendar tokens", async () => {
  const owner = await seedOwner();
  const other = await seedOwner();
  await getDatabase().transaction(async (transaction) => {
    await fixture(transaction, owner.householdId, "Permit, annual");
    await fixture(transaction, other.householdId, "Different household");
    await fixture(transaction, owner.householdId, "Old record", {
      expiryDate: "2029-12-31",
    });
  });
  await editCalendarFeed(owner.householdId, owner.userId, "generate");
  const token = await getCalendarToken(owner.householdId, owner.userId);
  expect(token).toHaveLength(43);
  const feed = await getCalendar(token!, "2030-01-01", (title) => title);
  const events = new ICAL.Component(ICAL.parse(feed!)).getAllSubcomponents(
    "vevent",
  );
  expect(events.map((event) => new ICAL.Event(event).summary)).toEqual([
    "Permit, annual",
  ]);
  await editCalendarFeed(owner.householdId, owner.userId, "revoke");
  expect(await getCalendar(token!, "2030-01-01", (title) => title)).toBeNull();
});
