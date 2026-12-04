import { count, eq, sql } from "drizzle-orm";
import { hasActiveTerm, plans } from "../../lib/billing";
import { getRuntimeConfig } from "../config";
import { getDatabase, type Database, type Transaction } from "../db/client";
import {
  files,
  householdMembers,
  households,
  subscriptions,
} from "../db/schema";

export class BillingError extends Error {
  constructor(
    readonly reason:
      | "billingReadOnly"
      | "storageLimit"
      | "memberLimit"
      | "manageSubscription"
      | "checkoutPending"
      | "unavailable",
  ) {
    super(reason);
  }
}

export async function getSubscription(
  householdId: string,
  database: Database | Transaction = getDatabase(),
) {
  const [subscription] = await database
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.householdId, householdId));
  return subscription;
}

export async function mayWriteHousehold(householdId: string) {
  if (!getRuntimeConfig().BILLING_ENABLED) return true;
  return hasActiveTerm(await getSubscription(householdId));
}

export async function lockBillingHousehold(
  transaction: Transaction,
  householdId: string,
) {
  await transaction
    .select({ id: households.id })
    .from(households)
    .where(eq(households.id, householdId))
    .for("no key update");
}

export async function guardHouseholdWrite(
  transaction: Transaction,
  householdId: string,
  limits: { addBytes?: number; addMembers?: number } = {},
) {
  if (!getRuntimeConfig().BILLING_ENABLED) return;
  await lockBillingHousehold(transaction, householdId);
  const subscription = await getSubscription(householdId, transaction);
  if (!hasActiveTerm(subscription) || !subscription?.plan)
    throw new BillingError("billingReadOnly");
  const plan = plans[subscription.plan];
  if (limits.addBytes) {
    const [usage] = await transaction
      .select({
        bytes: sql<number>`coalesce(sum(${files.sizeBytes}), 0)`.mapWith(
          Number,
        ),
      })
      .from(files)
      .where(eq(files.householdId, householdId));
    if (usage.bytes + limits.addBytes > plan.gigabytes * 1_000_000_000)
      throw new BillingError("storageLimit");
  }
  if (limits.addMembers) {
    const [usage] = await transaction
      .select({ members: count() })
      .from(householdMembers)
      .where(eq(householdMembers.householdId, householdId));
    if (usage.members + limits.addMembers > plan.members)
      throw new BillingError("memberLimit");
  }
}
