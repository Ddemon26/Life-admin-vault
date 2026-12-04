import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import Stripe from "stripe";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { exportArchive } from "@/server/archives/export";
import { createCheckout, createPortal } from "@/server/billing/checkout";
import { getBillingConfig } from "@/server/billing/config";
import {
  getSubscription,
  guardHouseholdWrite,
  mayWriteHousehold,
} from "@/server/billing/entitlements";
import {
  billingEvents,
  householdMembers,
  households,
  users,
} from "@/server/db/schema";
import { getDatabase } from "@/server/db/client";
import {
  createInvite,
  provisionHousehold,
  savePerson,
} from "@/server/households/queries";
import { POST } from "@/app/api/billing/webhook/route";

const stripe = new Stripe("sk_test_fixture");
const webhookSecret = "whsec_fixture";
const fixturePriceIds = {
  STRIPE_PRICE_PERSONAL_MONTHLY: "price_personal_monthly",
  STRIPE_PRICE_PERSONAL_YEARLY: "price_personal_yearly",
  STRIPE_PRICE_FAMILY_MONTHLY: "price_family_monthly",
  STRIPE_PRICE_FAMILY_YEARLY: "price_family_yearly",
};

vi.mock("@/server/billing/stripe", () => ({ getStripe: async () => stripe }));

beforeAll(() => {
  if (!process.env.TEST_DATABASE_URL)
    throw new Error(
      "Set TEST_DATABASE_URL to a dedicated PostgreSQL test database.",
    );
  const environment = {
    DATABASE_URL: process.env.TEST_DATABASE_URL,
    APP_URL: "http://localhost:3000",
    AUTH_SECRET: "test-only-secret-01234567890123456",
    ENCRYPTION_KEY: "00".repeat(32),
    STORAGE_DRIVER: "local",
    STORAGE_PATH: "./storage",
    SMTP_URL: "smtp://localhost:1025",
    EMAIL_FROM: "vault@example.test",
    BILLING_ENABLED: "true",
    STRIPE_SECRET_KEY: "sk_test_fixture",
    STRIPE_WEBHOOK_SECRET: webhookSecret,
    ...fixturePriceIds,
  };
  for (const [key, value] of Object.entries(environment))
    vi.stubEnv(key, value);
  execFileSync(process.execPath, [
    "--import",
    "tsx",
    "src/server/db/migrate.ts",
  ]);
});

afterAll(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

async function seedOwner() {
  return getDatabase().transaction(async (transaction) => {
    const [user] = await transaction
      .insert(users)
      .values({
        name: "Billing test owner",
        email: `${randomUUID()}@example.test`,
        emailVerified: true,
      })
      .returning();
    await provisionHousehold(transaction, user);
    const [household] = await transaction
      .select()
      .from(households)
      .where(eq(households.primaryUserId, user.id));
    return {
      householdId: household.id,
      userId: user.id,
      email: user.email,
      ip: null,
    };
  });
}

it("applies signed Stripe checkout, failed payment, and cancellation events while preserving export access", async () => {
  const owner = await seedOwner();
  const outsider = await seedOwner();
  const config = getBillingConfig()!;
  const { householdId } = owner;
  const customer = `cus_${randomUUID()}`;
  const subscription = `sub_${randomUUID()}`;
  const checkout = "cs_test_fixture";
  const checkoutUrl = "https://checkout.stripe.com/test";
  const portalUrl = "https://billing.stripe.com/test";
  const now = Math.floor(Date.now() / 1_000);
  const term = now + 14 * 86_400;
  const price = vi.spyOn(stripe.prices, "retrieve").mockResolvedValue({
    active: true,
    currency: "usd",
    unit_amount: 400,
    recurring: { interval: "month", interval_count: 1 },
  } as Stripe.Response<Stripe.Price>);
  vi.spyOn(stripe.customers, "create").mockResolvedValue({
    id: customer,
  } as Stripe.Response<Stripe.Customer>);
  const createSession = vi
    .spyOn(stripe.checkout.sessions, "create")
    .mockResolvedValue({
      id: checkout,
      url: checkoutUrl,
    } as Stripe.Response<Stripe.Checkout.Session>);
  vi.spyOn(stripe.checkout.sessions, "retrieve").mockResolvedValue({
    id: checkout,
    status: "open",
    url: checkoutUrl,
  } as Stripe.Response<Stripe.Checkout.Session>);
  const createPortalSession = vi
    .spyOn(stripe.billingPortal.sessions, "create")
    .mockResolvedValue({
      url: portalUrl,
    } as Stripe.Response<Stripe.BillingPortal.Session>);
  const retrieve = vi.spyOn(stripe.subscriptions, "retrieve");
  function setState(
    status: Stripe.Subscription.Status,
    priceId = config.prices.personal.monthly,
  ) {
    retrieve.mockResolvedValue({
      id: subscription,
      customer,
      status,
      metadata: { householdId },
      trial_start: now,
      trial_end: term,
      items: {
        data: [
          { price: { id: priceId }, quantity: 1, current_period_end: term },
        ],
      },
    } as unknown as Stripe.Response<Stripe.Subscription>);
  }
  function event(
    type: string,
    object: object,
    id = `evt_${randomUUID()}`,
    created = now,
  ) {
    const body = JSON.stringify({
      id,
      type,
      livemode: false,
      created,
      data: { object: { customer, ...object } },
    });
    const signature = stripe.webhooks.generateTestHeaderString({
      payload: body,
      secret: webhookSecret,
      timestamp: now,
    });
    return { body, signature };
  }
  function send({ body, signature }: ReturnType<typeof event>) {
    return POST(
      new Request("http://localhost:3000/api/billing/webhook", {
        method: "POST",
        body,
        headers: { "stripe-signature": signature },
      }),
    );
  }

  expect(await mayWriteHousehold(householdId)).toBe(false);
  await expect(
    createCheckout(
      stripe,
      config,
      { ...outsider, householdId },
      "personal",
      "monthly",
    ),
  ).rejects.toMatchObject({ reason: "forbidden" });
  expect(price).not.toHaveBeenCalled();
  expect(
    await createCheckout(stripe, config, owner, "personal", "monthly"),
  ).toBe(checkoutUrl);
  expect(
    await createCheckout(stripe, config, owner, "personal", "monthly"),
  ).toBe(checkoutUrl);
  expect(createSession).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      mode: "subscription",
      customer,
      line_items: [{ price: config.prices.personal.monthly, quantity: 1 }],
      subscription_data: { metadata: { householdId }, trial_period_days: 14 },
    }),
    expect.objectContaining({ idempotencyKey: expect.any(String) }),
  );

  setState("trialing");
  const completed = event("checkout.session.completed", {
    id: checkout,
    subscription,
  });
  expect(
    (
      await send({
        ...completed,
        body: completed.body.replace(checkout, "cs_tampered"),
      })
    ).status,
  ).toBe(400);
  expect(retrieve).not.toHaveBeenCalled();
  expect((await send(completed)).status).toBe(204);
  expect((await send(completed)).status).toBe(204);
  expect(retrieve).toHaveBeenCalledExactlyOnceWith(subscription);
  expect(await getSubscription(householdId)).toMatchObject({
    status: "trialing",
    plan: "personal",
    stripeCheckoutId: null,
    currentPeriodEnd: new Date(term * 1_000),
  });
  expect(await mayWriteHousehold(householdId)).toBe(true);
  await expect(
    createPortal(stripe, config, { ...outsider, householdId }),
  ).rejects.toMatchObject({ reason: "forbidden" });
  expect(await createPortal(stripe, config, owner)).toBe(portalUrl);
  expect(createPortalSession).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ customer }),
  );

  const invite = {
    householdId,
    actorId: owner.userId,
    email: outsider.email,
    role: "adult",
  } as const;
  const database = getDatabase();
  const checkStorage = (addBytes: number) =>
    database.transaction((transaction) =>
      guardHouseholdWrite(transaction, householdId, { addBytes }),
    );
  await expect(createInvite(invite)).rejects.toMatchObject({
    reason: "memberLimit",
  });
  await expect(checkStorage(10_000_000_000)).resolves.toBeUndefined();
  await expect(checkStorage(10_000_000_001)).rejects.toMatchObject({
    reason: "storageLimit",
  });

  setState("active", config.prices.family.yearly);
  expect(
    (await send(event("customer.subscription.updated", { id: subscription })))
      .status,
  ).toBe(204);
  expect(await getSubscription(householdId)).toMatchObject({
    status: "active",
    plan: "family",
  });
  await expect(createInvite(invite)).resolves.toHaveProperty("rawToken");
  const members = await database
    .insert(users)
    .values(
      Array.from({ length: 5 }, () => ({
        name: "Family plan member",
        email: `${randomUUID()}@example.test`,
        emailVerified: true,
      })),
    )
    .returning({ userId: users.id });
  await database.insert(householdMembers).values(
    members.map(({ userId }) => ({
      householdId,
      userId,
      role: "adult" as const,
    })),
  );
  await expect(createInvite(invite)).rejects.toMatchObject({
    reason: "memberLimit",
  });
  await expect(checkStorage(50_000_000_000)).resolves.toBeUndefined();
  await expect(checkStorage(50_000_000_001)).rejects.toMatchObject({
    reason: "storageLimit",
  });

  const invoice = { parent: { subscription_details: { subscription } } };
  setState("past_due", config.prices.family.yearly);
  expect((await send(event("invoice.payment_failed", invoice))).status).toBe(
    204,
  );
  expect(await getSubscription(householdId)).toMatchObject({
    status: "past_due",
  });
  expect(await mayWriteHousehold(householdId)).toBe(false);
  await expect(
    savePerson({
      householdId,
      actorId: owner.userId,
      displayName: "Blocked",
      userId: null,
    }),
  ).rejects.toMatchObject({ reason: "billingReadOnly" });

  setState("active", config.prices.family.yearly);
  expect((await send(event("invoice.paid", invoice))).status).toBe(204);
  expect(await mayWriteHousehold(householdId)).toBe(true);

  setState("canceled", config.prices.family.yearly);
  expect(
    (await send(event("customer.subscription.deleted", { id: subscription })))
      .status,
  ).toBe(204);
  expect(
    (
      await send(
        event(
          "customer.subscription.updated",
          { id: subscription },
          undefined,
          now - 20,
        ),
      )
    ).status,
  ).toBe(204);
  expect(await getSubscription(householdId)).toMatchObject({
    status: "canceled",
  });
  expect(await mayWriteHousehold(householdId)).toBe(false);
  expect(
    await database
      .select()
      .from(billingEvents)
      .where(eq(billingEvents.householdId, householdId)),
  ).toHaveLength(6);
  const zip = Buffer.from(
    await new Response(await exportArchive(owner)).arrayBuffer(),
  );
  expect(zip.subarray(0, 2).toString()).toBe("PK");

  await createCheckout(stripe, config, owner, "personal", "monthly");
  expect(createSession.mock.calls[1][0]?.subscription_data).toEqual({
    metadata: { householdId },
  });
});
