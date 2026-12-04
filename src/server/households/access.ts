import { and, eq } from "drizzle-orm";
import { lockBillingHousehold } from "../billing/entitlements";
import { getRuntimeConfig } from "../config";
import { getDatabase, type Transaction } from "../db/client";
import { householdMembers, households } from "../db/schema";

export type Role = (typeof householdMembers.$inferSelect)["role"];
export const writeRoles = ["owner", "adult"] as const;

export class HouseholdError extends Error {
  constructor(
    readonly reason:
      | "forbidden"
      | "inviteInvalid"
      | "inviteAlreadyMember"
      | "personLinkConflict",
  ) {
    super(reason);
  }
}

export function membershipWhere(householdId: string, userId: string) {
  return and(
    eq(householdMembers.householdId, householdId),
    eq(householdMembers.userId, userId),
  );
}

export async function lockMembership(
  transaction: Transaction,
  householdId: string,
  userId: string,
  roles: readonly Role[],
) {
  // Hosted writes lock the household before they lock individual memberships.
  if (getRuntimeConfig().BILLING_ENABLED)
    await lockBillingHousehold(transaction, householdId);
  const [member] = await transaction
    .select({ role: householdMembers.role })
    .from(householdMembers)
    .where(membershipWhere(householdId, userId))
    .for("share");
  if (!member || !roles.includes(member.role))
    throw new HouseholdError("forbidden");
}

export async function getHouseholdAccess(householdId: string, userId: string) {
  const [household] = await getDatabase()
    .select({
      id: households.id,
      name: households.name,
      role: householdMembers.role,
    })
    .from(households)
    .innerJoin(
      householdMembers,
      eq(households.id, householdMembers.householdId),
    )
    .where(membershipWhere(householdId, userId));
  return household ?? null;
}

export function listHouseholds(userId: string) {
  return getDatabase()
    .select({
      id: households.id,
      name: households.name,
      role: householdMembers.role,
    })
    .from(householdMembers)
    .innerJoin(households, eq(households.id, householdMembers.householdId))
    .where(eq(householdMembers.userId, userId))
    .orderBy(households.name, households.id);
}
