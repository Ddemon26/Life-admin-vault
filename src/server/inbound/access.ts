import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { getDatabase } from "../db/client";
import { guardHouseholdWrite } from "../billing/entitlements";
import { householdMembers, households, users } from "../db/schema";
import { lockMembership, writeRoles } from "../households/access";

export async function inboundSender(token: string, email: string) {
  const [result] = await getDatabase()
    .select({ householdId: households.id, userId: users.id })
    .from(households)
    .innerJoin(
      householdMembers,
      eq(householdMembers.householdId, households.id),
    )
    .innerJoin(users, eq(users.id, householdMembers.userId))
    .where(
      and(
        eq(households.inboundToken, token),
        eq(users.email, email),
        eq(users.emailVerified, true),
        inArray(householdMembers.role, writeRoles),
      ),
    );
  return result ?? null;
}

export async function getInboundToken(householdId: string, userId: string) {
  const [result] = await getDatabase()
    .select({ token: households.inboundToken })
    .from(households)
    .innerJoin(
      householdMembers,
      eq(householdMembers.householdId, households.id),
    )
    .where(
      and(
        eq(households.id, householdId),
        eq(householdMembers.userId, userId),
        inArray(householdMembers.role, writeRoles),
      ),
    );
  return result?.token ?? null;
}

export async function replaceInboundToken(householdId: string, userId: string) {
  await getDatabase().transaction(async (transaction) => {
    await lockMembership(transaction, householdId, userId, ["owner"]);
    await guardHouseholdWrite(transaction, householdId);
    const token = randomUUID().replaceAll("-", "");
    await transaction
      .update(households)
      .set({ inboundToken: token, updatedAt: new Date() })
      .where(eq(households.id, householdId));
  });
}
