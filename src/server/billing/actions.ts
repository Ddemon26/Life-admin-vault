"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { billingIntervals, planNames } from "@/lib/billing";
import type { FormState } from "@/lib/forms";
import { messages } from "@/messages/en";
import { getSession } from "../auth/auth";
import { HouseholdError } from "../households/access";
import { createCheckout, createPortal } from "./checkout";
import { getBillingConfig } from "./config";
import { BillingError } from "./entitlements";
import { getStripe } from "./stripe";

function failure(error: unknown): FormState {
  if (error instanceof BillingError)
    return { error: messages.billing[error.reason] };
  if (error instanceof HouseholdError)
    return { error: messages.household.forbidden };
  console.error("A billing operation could not be completed.");
  return { error: messages.billing.unavailable };
}

export async function startCheckout(
  _previous: FormState,
  data: FormData,
): Promise<FormState> {
  const input = z
    .object({
      householdId: z.uuid(),
      plan: z.enum(planNames),
      interval: z.enum(billingIntervals),
    })
    .safeParse(Object.fromEntries(data));
  if (!input.success) return { error: messages.common.invalid };
  const config = getBillingConfig();
  const session = await getSession();
  if (!config || !session?.user.emailVerified)
    return { error: messages.household.forbidden };
  let url: string;
  try {
    const stripe = await getStripe();
    if (!stripe) return { error: messages.billing.unavailable };
    const { householdId, plan, interval } = input.data;
    url = await createCheckout(
      stripe,
      config,
      { householdId, userId: session.user.id, email: session.user.email },
      plan,
      interval,
    );
  } catch (error) {
    return failure(error);
  }
  redirect(url);
}

export async function openBillingPortal(
  _previous: FormState,
  data: FormData,
): Promise<FormState> {
  const household = z.uuid().safeParse(data.get("householdId"));
  if (!household.success) return { error: messages.common.invalid };
  const config = getBillingConfig();
  const session = await getSession();
  if (!config || !session?.user.emailVerified)
    return { error: messages.household.forbidden };
  let url: string;
  try {
    const stripe = await getStripe();
    if (!stripe) return { error: messages.billing.unavailable };
    url = await createPortal(stripe, config, {
      householdId: household.data,
      userId: session.user.id,
    });
  } catch (error) {
    return failure(error);
  }
  redirect(url);
}
