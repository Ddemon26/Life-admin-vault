import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type Stripe from "stripe";
import {
  plans,
  trialDays,
  type BillingInterval,
  type PlanName,
} from "../../lib/billing";
import { getDatabase } from "../db/client";
import { subscriptions } from "../db/schema";
import { lockMembership } from "../households/access";
import type { BillingConfig } from "./config";
import { BillingError, getSubscription } from "./entitlements";

type Owner = { householdId: string; userId: string; email: string };

function settingsUrl(config: BillingConfig, householdId: string) {
  return new URL(`/households/${householdId}/settings`, config.appUrl).href;
}

export async function createCheckout(
  stripe: Stripe,
  config: BillingConfig,
  { householdId, userId, email }: Owner,
  plan: PlanName,
  billing: BillingInterval,
) {
  return getDatabase().transaction(async (transaction) => {
    await lockMembership(transaction, householdId, userId, ["owner"]);
    let subscription = await getSubscription(householdId, transaction);
    if (
      subscription?.stripeSubscriptionId &&
      subscription.status !== "canceled" &&
      subscription.status !== "incomplete_expired"
    ) {
      throw new BillingError("manageSubscription");
    }

    const priceId = config.prices[plan][billing];
    if (subscription?.stripeCheckoutId) {
      const existing = await stripe.checkout.sessions.retrieve(
        subscription.stripeCheckoutId,
      );
      if (existing.status === "complete")
        throw new BillingError("checkoutPending");
      if (existing.status === "open") {
        if (existing.url && subscription.stripePendingPrice === priceId)
          return existing.url;
        await stripe.checkout.sessions.expire(existing.id);
      }
    }

    const price = await stripe.prices.retrieve(priceId);
    if (
      !price.active ||
      price.currency !== "usd" ||
      price.unit_amount !== plans[plan][billing] * 100 ||
      price.recurring?.interval !==
        (billing === "monthly" ? "month" : "year") ||
      price.recurring.interval_count !== 1
    ) {
      throw new BillingError("unavailable");
    }
    if (!subscription) {
      const customer = await stripe.customers.create(
        { email, metadata: { householdId } },
        { idempotencyKey: `life-vault-customer-v1:${householdId}` },
      );
      [subscription] = await transaction
        .insert(subscriptions)
        .values({ householdId, stripeCustomerId: customer.id })
        .returning();
    }

    const returnUrl = settingsUrl(config, householdId);
    const checkout = await stripe.checkout.sessions.create(
      {
        mode: "subscription",
        customer: subscription.stripeCustomerId,
        line_items: [{ price: priceId, quantity: 1 }],
        client_reference_id: householdId,
        metadata: { householdId },
        subscription_data: {
          metadata: { householdId },
          ...(subscription.trialUsedAt ? {} : { trial_period_days: trialDays }),
        },
        success_url: `${returnUrl}?checkout=complete`,
        cancel_url: returnUrl,
      },
      { idempotencyKey: `life-vault-checkout-v1:${randomUUID()}` },
    );
    if (!checkout.url) throw new BillingError("unavailable");
    await transaction
      .update(subscriptions)
      .set({
        stripeCheckoutId: checkout.id,
        stripePendingPrice: priceId,
        updatedAt: new Date(),
      })
      .where(eq(subscriptions.householdId, householdId));
    return checkout.url;
  });
}

export async function createPortal(
  stripe: Stripe,
  config: BillingConfig,
  { householdId, userId }: Omit<Owner, "email">,
) {
  return getDatabase().transaction(async (transaction) => {
    await lockMembership(transaction, householdId, userId, ["owner"]);
    const subscription = await getSubscription(householdId, transaction);
    if (!subscription) throw new BillingError("unavailable");
    const portal = await stripe.billingPortal.sessions.create({
      customer: subscription.stripeCustomerId,
      return_url: settingsUrl(config, householdId),
    });
    return portal.url;
  });
}
