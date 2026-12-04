import { and, eq } from "drizzle-orm";
import type Stripe from "stripe";
import { z } from "zod";
import { planNames, subscriptionStatuses } from "../../lib/billing";
import { getDatabase } from "../db/client";
import { billingEvents, households, subscriptions } from "../db/schema";
import type { BillingConfig } from "./config";
import { getSubscription, lockBillingHousehold } from "./entitlements";

export class InvalidStripeSignature extends Error {}

function externalId(resource: { id: string } | string | null | undefined) {
  return typeof resource === "string" ? resource : resource?.id;
}

function eventSubscription(event: Stripe.Event) {
  switch (event.type) {
    case "checkout.session.completed":
      return externalId(event.data.object.subscription);
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      return event.data.object.id;
    case "invoice.payment_failed":
    case "invoice.paid": {
      const invoice = event.data.object;
      return externalId(
        invoice.parent?.subscription_details?.subscription ??
          (invoice as { subscription?: string }).subscription,
      );
    }
    default:
      return undefined;
  }
}

export async function handleStripeWebhook(
  stripe: Stripe,
  config: BillingConfig,
  body: Buffer,
  signature: string,
) {
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(
      body,
      signature,
      config.webhookSecret,
    );
  } catch {
    throw new InvalidStripeSignature();
  }
  if (event.livemode !== /^(?:sk|rk)_live_/.test(config.secret))
    throw new InvalidStripeSignature();
  const stripeId = eventSubscription(event);
  const stripeCustomerId =
    "customer" in event.data.object
      ? externalId(event.data.object.customer)
      : undefined;
  if (!stripeId || !stripeCustomerId) return;
  const database = getDatabase();
  const [customer] = await database
    .select({ householdId: subscriptions.householdId })
    .from(subscriptions)
    .where(eq(subscriptions.stripeCustomerId, stripeCustomerId));
  if (!customer) return;
  const { householdId } = customer;

  await database.transaction(async (transaction) => {
    await lockBillingHousehold(transaction, householdId);
    const recorded = await getSubscription(householdId, transaction);
    if (!recorded || recorded.stripeCustomerId !== stripeCustomerId) return;
    const [receipt] = await transaction
      .insert(billingEvents)
      .values({ householdId, eventId: event.id })
      .onConflictDoNothing({ target: billingEvents.eventId })
      .returning({ id: billingEvents.id });
    if (!receipt) return;

    // Fetch inside the household lock so parallel deliveries apply current Stripe state in order.
    const current = await stripe.subscriptions.retrieve(stripeId);
    if (
      current.metadata.householdId !== householdId ||
      externalId(current.customer) !== stripeCustomerId
    )
      return;
    const status = z.enum(subscriptionStatuses).safeParse(current.status).data;
    const [item] = current.items.data;
    const plan = planNames.find(
      (name) =>
        config.prices[name].monthly === item?.price.id ||
        config.prices[name].yearly === item?.price.id,
    );
    if (
      !status ||
      !plan ||
      current.items.data.length !== 1 ||
      item.quantity !== 1
    )
      throw new Error("An unsupported Stripe subscription was received.");
    const period =
      status === "trialing" && current.trial_end
        ? current.trial_end
        : item.current_period_end;
    if (!Number.isFinite(period))
      throw new Error("The Stripe subscription period was unavailable.");

    const previousId = recorded.stripeSubscriptionId;
    const changingSubscription = previousId !== current.id;
    const timestamp = new Date(event.created * 1_000);
    if (
      changingSubscription &&
      previousId &&
      ((recorded.status !== "canceled" &&
        recorded.status !== "incomplete_expired") ||
        status === "canceled" ||
        status === "incomplete_expired" ||
        (recorded.lastStripeEventAt && timestamp < recorded.lastStripeEventAt))
    )
      return;

    const updatedAt = new Date();
    await transaction
      .update(subscriptions)
      .set({
        stripeSubscriptionId: current.id,
        plan,
        status,
        currentPeriodEnd: new Date(period * 1_000),
        updatedAt,
        trialUsedAt:
          recorded.trialUsedAt ??
          (current.trial_start ? new Date(current.trial_start * 1_000) : null),
        lastStripeEventAt:
          recorded.lastStripeEventAt && recorded.lastStripeEventAt > timestamp
            ? recorded.lastStripeEventAt
            : timestamp,
        ...(changingSubscription ||
        (event.type === "checkout.session.completed" &&
          recorded.stripeCheckoutId === event.data.object.id)
          ? { stripeCheckoutId: null, stripePendingPrice: null }
          : {}),
      })
      .where(
        and(
          eq(subscriptions.householdId, householdId),
          eq(subscriptions.id, recorded.id),
        ),
      );
    await transaction
      .update(households)
      .set({ plan, updatedAt })
      .where(eq(households.id, householdId));
  });
}
