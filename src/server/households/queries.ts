import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, eq, gt, isNull, ne } from "drizzle-orm";
import { z } from "zod";
import { messages } from "@/messages/en";
import { getDatabase, type Transaction } from "../db/client";
import { guardHouseholdWrite } from "../billing/entitlements";
import {
  auditLog,
  householdMembers,
  households,
  invites,
  people,
  users,
} from "../db/schema";
import { wrapNewHouseholdKey } from "../storage/encryption";
import {
  HouseholdError,
  lockMembership,
  membershipWhere,
  writeRoles,
} from "./access";

export const inviteToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export type InviteRole = (typeof invites.$inferSelect)["role"];

export async function provisionHousehold(
  transaction: Transaction,
  user: { id: string; name: string },
) {
  const id = randomUUID();
  await transaction.insert(households).values({
    id,
    primaryUserId: user.id,
    name: messages.household.defaultName(user.name),
    wrappedDataKey: wrapNewHouseholdKey(id),
  });
  await transaction
    .insert(householdMembers)
    .values({ householdId: id, userId: user.id, role: "owner" });
}

export async function getHouseholdSummary(householdId: string, userId: string) {
  return getDatabase().transaction(async (transaction) => {
    const [household] = await transaction
      .select({
        id: households.id,
        name: households.name,
        role: householdMembers.role,
      })
      .from(householdMembers)
      .innerJoin(households, eq(households.id, householdMembers.householdId))
      .where(membershipWhere(householdId, userId))
      .for("share", { of: householdMembers });
    if (!household) return null;

    const members = await transaction
      .select({
        id: householdMembers.id,
        userId: users.id,
        name: users.name,
        role: householdMembers.role,
      })
      .from(householdMembers)
      .innerJoin(users, eq(users.id, householdMembers.userId))
      .where(eq(householdMembers.householdId, householdId))
      .orderBy(users.name);
    const profiles = await transaction
      .select({
        id: people.id,
        displayName: people.displayName,
        userId: people.userId,
      })
      .from(people)
      .where(eq(people.householdId, householdId))
      .orderBy(people.displayName);
    return { household, members, profiles };
  });
}

function digestToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function activeInvite(token: string) {
  return and(
    eq(invites.token, digestToken(token)),
    isNull(invites.acceptedAt),
    gt(invites.expiresAt, new Date()),
  );
}

export async function isValidInvite(token: string, email?: string) {
  const [invite] = await getDatabase()
    .select({ email: invites.email })
    .from(invites)
    .where(activeInvite(token));
  return Boolean(invite && (email === undefined || invite.email === email));
}

export async function createInvite(input: {
  householdId: string;
  actorId: string;
  email: string;
  role: InviteRole;
}) {
  const { householdId, actorId, email, role } = input;
  return getDatabase().transaction(async (transaction) => {
    await lockMembership(transaction, householdId, actorId, ["owner"]);
    await guardHouseholdWrite(transaction, householdId, { addMembers: 1 });
    const [existing] = await transaction
      .select({ id: householdMembers.id })
      .from(householdMembers)
      .innerJoin(users, eq(users.id, householdMembers.userId))
      .where(
        and(
          eq(householdMembers.householdId, householdId),
          eq(users.email, email),
        ),
      );
    if (existing) throw new HouseholdError("inviteAlreadyMember");

    const [household] = await transaction
      .select({ name: households.name })
      .from(households)
      .where(eq(households.id, householdId));
    const rawToken = randomBytes(32).toString("base64url");
    const updatedAt = new Date();
    const expiresAt = new Date(updatedAt.getTime() + 7 * 24 * 60 * 60 * 1_000);
    const token = digestToken(rawToken);
    await transaction
      .insert(invites)
      .values({ householdId, email, role, token, expiresAt })
      .onConflictDoUpdate({
        target: [invites.householdId, invites.email],
        set: { role, token, expiresAt, updatedAt, acceptedAt: null },
      });
    return { rawToken, householdName: household.name };
  });
}

export async function acceptInvite(
  token: string,
  user: { id: string; email: string; emailVerified: boolean },
  ip: string | null,
) {
  if (!user.emailVerified) throw new HouseholdError("forbidden");
  return getDatabase().transaction(async (transaction) => {
    const [candidate] = await transaction
      .select({ householdId: invites.householdId })
      .from(invites)
      .where(and(activeInvite(token), eq(invites.email, user.email)));
    if (!candidate) throw new HouseholdError("inviteInvalid");
    const { householdId } = candidate;
    await guardHouseholdWrite(transaction, householdId, { addMembers: 1 });
    const [invite] = await transaction
      .select()
      .from(invites)
      .where(
        and(
          eq(invites.householdId, householdId),
          activeInvite(token),
          eq(invites.email, user.email),
        ),
      )
      .for("update");
    if (!invite) throw new HouseholdError("inviteInvalid");

    const [member] = await transaction
      .insert(householdMembers)
      .values({ householdId, userId: user.id, role: invite.role })
      .onConflictDoNothing({
        target: [householdMembers.householdId, householdMembers.userId],
      })
      .returning({ id: householdMembers.id });
    const acceptedAt = new Date();
    await transaction
      .update(invites)
      .set({ acceptedAt, updatedAt: acceptedAt })
      .where(
        and(eq(invites.householdId, householdId), eq(invites.id, invite.id)),
      );
    if (member)
      await transaction.insert(auditLog).values({
        householdId,
        userId: user.id,
        action: "member.joined",
        targetType: "member",
        targetId: member.id,
        ip,
      });
    return householdId;
  });
}

export async function updateMember(input: {
  householdId: string;
  actorId: string;
  memberId: string;
  role: InviteRole | null;
  ip: string | null;
}) {
  const { householdId, actorId, memberId, role, ip } = input;
  return getDatabase().transaction(async (transaction) => {
    await lockMembership(transaction, householdId, actorId, ["owner"]);
    await guardHouseholdWrite(transaction, householdId);
    const target = and(
      eq(householdMembers.householdId, householdId),
      eq(householdMembers.id, memberId),
      ne(householdMembers.role, "owner"),
    );
    const [member] = await transaction
      .select({ userId: householdMembers.userId, role: householdMembers.role })
      .from(householdMembers)
      .where(target)
      .for("update");
    if (!member) throw new HouseholdError("forbidden");
    if (member.role === role) return;

    if (role === null) {
      await transaction
        .update(people)
        .set({ userId: null, updatedAt: new Date() })
        .where(
          and(
            eq(people.householdId, householdId),
            eq(people.userId, member.userId),
          ),
        );
      await transaction.delete(householdMembers).where(target);
    } else {
      await transaction
        .update(householdMembers)
        .set({ role, updatedAt: new Date() })
        .where(target);
    }
    await transaction.insert(auditLog).values({
      householdId,
      userId: actorId,
      action: role === null ? "member.removed" : "member.role_changed",
      targetType: "member",
      targetId: memberId,
      ip,
    });
  });
}

export async function savePerson(input: {
  householdId: string;
  actorId: string;
  displayName: string;
  personId?: string;
  userId: string | null;
}) {
  const { householdId, actorId, displayName, personId, userId } = input;
  try {
    return await getDatabase().transaction(async (transaction) => {
      await lockMembership(transaction, householdId, actorId, writeRoles);
      await guardHouseholdWrite(transaction, householdId);
      await transaction
        .select({ id: households.id })
        .from(households)
        .where(eq(households.id, householdId))
        .for("share");
      if (userId && userId !== actorId)
        await lockMembership(transaction, householdId, userId, [
          "owner",
          "adult",
          "viewer",
        ]);
      if (!personId) {
        await transaction
          .insert(people)
          .values({ householdId, displayName, userId });
        return;
      }
      const [person] = await transaction
        .update(people)
        .set({ displayName, userId, updatedAt: new Date() })
        .where(
          and(eq(people.householdId, householdId), eq(people.id, personId)),
        )
        .returning({ id: people.id });
      if (!person) throw new HouseholdError("forbidden");
    });
  } catch (error) {
    if (
      error instanceof Error &&
      "cause" in error &&
      typeof error.cause === "object" &&
      error.cause !== null &&
      "constraint" in error.cause &&
      error.cause.constraint === "people_household_id_user_id_unique"
    ) {
      throw new HouseholdError("personLinkConflict");
    }
    throw error;
  }
}
