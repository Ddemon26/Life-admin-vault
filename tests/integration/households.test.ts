import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { messages } from "@/messages/en";
import { signUp } from "@/server/auth/actions";
import { allowAuthRequest } from "@/server/auth/rate-limit";
import { getDatabase } from "@/server/db/client";
import {
  householdMembers,
  households,
  invites,
  users,
} from "@/server/db/schema";
import { getHouseholdAccess } from "@/server/households/access";
import {
  acceptInvite,
  createInvite,
  getHouseholdSummary,
  provisionHousehold,
  savePerson,
  updateMember,
} from "@/server/households/queries";

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "127.0.0.1" }),
}));
vi.mock("@/server/email/sender", () => ({ sendEmail: vi.fn() }));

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
  vi.stubEnv("SIGNUPS_ENABLED", "false");
  execFileSync(process.execPath, [
    "--import",
    "tsx",
    "src/server/db/migrate.ts",
  ]);
});

afterAll(() => vi.unstubAllEnvs());

async function seedUser() {
  return getDatabase().transaction(async (transaction) => {
    const email = `${randomUUID()}@example.test`;
    const [user] = await transaction
      .insert(users)
      .values({ name: "Test user", email, emailVerified: true })
      .returning();
    await provisionHousehold(transaction, user);
    const [household] = await transaction
      .select({ id: households.id })
      .from(households)
      .where(eq(households.primaryUserId, user.id));
    return { user, householdId: household.id };
  });
}

it("prevents cross-household reads and edits and enforces role changes on the server", async () => {
  const owner = await seedUser();
  const outsider = await seedUser();
  const { householdId } = owner;

  await savePerson({
    householdId,
    actorId: owner.user.id,
    displayName: "Private profile",
    userId: null,
  });
  const initial = await getHouseholdSummary(householdId, owner.user.id);
  expect(initial?.profiles).toHaveLength(1);
  const personId = initial!.profiles[0].id;
  expect(await getHouseholdAccess(householdId, outsider.user.id)).toBeNull();
  expect(await getHouseholdSummary(householdId, outsider.user.id)).toBeNull();
  await expect(
    savePerson({
      householdId: outsider.householdId,
      actorId: outsider.user.id,
      personId,
      displayName: "Wrong tenant",
      userId: null,
    }),
  ).rejects.toMatchObject({ reason: "forbidden" });

  const { rawToken } = await createInvite({
    householdId,
    actorId: owner.user.id,
    email: outsider.user.email,
    role: "viewer",
  });
  expect(await acceptInvite(rawToken, outsider.user, null)).toBe(householdId);
  await expect(
    acceptInvite(rawToken, outsider.user, null),
  ).rejects.toMatchObject({ reason: "inviteInvalid" });
  await expect(
    savePerson({
      householdId,
      actorId: outsider.user.id,
      personId,
      displayName: "Viewer update",
      userId: null,
    }),
  ).rejects.toMatchObject({ reason: "forbidden" });
  const summary = await getHouseholdSummary(householdId, owner.user.id);
  const member = summary?.members.find(
    (item) => item.userId === outsider.user.id,
  );
  expect(member?.role).toBe("viewer");

  await updateMember({
    householdId,
    actorId: owner.user.id,
    memberId: member!.id,
    role: "adult",
    ip: null,
  });
  await savePerson({
    householdId,
    actorId: outsider.user.id,
    personId,
    displayName: "Updated",
    userId: outsider.user.id,
  });
  expect(
    (await getHouseholdSummary(householdId, owner.user.id))?.profiles[0],
  ).toMatchObject({ displayName: "Updated", userId: outsider.user.id });
  await updateMember({
    householdId,
    actorId: owner.user.id,
    memberId: member!.id,
    role: null,
    ip: null,
  });
  expect(await getHouseholdSummary(householdId, outsider.user.id)).toBeNull();
  expect(
    (await getHouseholdSummary(householdId, owner.user.id))?.profiles[0].userId,
  ).toBeNull();
});

it("allows invite signup with signups closed, then provisions an owner household", async () => {
  const owner = await seedUser();
  const email = `${randomUUID()}@example.test`;
  const data = new FormData();
  data.set("email", email);
  data.set("password", "A long registration test password");
  data.set("name", "Invited user");
  expect(await signUp({}, data)).toEqual({ error: messages.auth.unavailable });
  expect(
    await getDatabase().select().from(users).where(eq(users.email, email)),
  ).toEqual([]);

  const invite = await createInvite({
    householdId: owner.householdId,
    actorId: owner.user.id,
    email,
    role: "viewer",
  });
  data.set("invite", invite.rawToken);
  expect(await signUp({}, data)).toEqual({
    message: messages.auth.verifyNotice,
  });
  const [account] = await getDatabase()
    .select()
    .from(users)
    .where(eq(users.email, email));
  expect(account.emailVerified).toBe(false);
  const [member] = await getDatabase()
    .select()
    .from(householdMembers)
    .where(eq(householdMembers.userId, account.id));
  expect(member.role).toBe("owner");
  await expect(
    acceptInvite(invite.rawToken, account, null),
  ).rejects.toMatchObject({ reason: "forbidden" });
  const [row] = await getDatabase()
    .select()
    .from(invites)
    .where(eq(invites.householdId, owner.householdId));
  expect(row.token).not.toBe(invite.rawToken);
  expect(row.expiresAt.getTime() - row.createdAt.getTime()).toBeGreaterThan(
    7 * 86_400_000 - 1_000,
  );
});

it("throttles repeated authentication attempts for the same address", async () => {
  const email = `${randomUUID()}@example.test`;
  const groups = randomUUID().replaceAll("-", "").slice(0, 24).match(/.{4}/g);
  const metadata = new Headers({
    "x-forwarded-for": `2001:db8:${groups!.join(":")}`,
  });
  for (let attempt = 0; attempt < 8; attempt++) {
    expect(await allowAuthRequest("login", email, metadata)).toBe(true);
  }
  expect(await allowAuthRequest("login", email, metadata)).toBe(false);
  expect(await allowAuthRequest("email-reset", email, metadata)).toBe(true);
});
