"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { FormState } from "@/lib/forms";
import { messages } from "@/messages/en";
import { getSession } from "../auth/auth";
import { BillingError } from "../billing/entitlements";
import { getRuntimeConfig } from "../config";
import { HouseholdError } from "../households/access";
import { replaceInboundToken } from "./access";

export async function replaceForwardingAddress(
  _previous: FormState,
  data: FormData,
): Promise<FormState> {
  if (!getRuntimeConfig().INBOUND_EMAIL_DOMAIN)
    return { error: messages.inbound.unavailable };
  const household = z.uuid().safeParse(data.get("householdId"));
  if (!household.success) return { error: messages.common.invalid };
  const session = await getSession();
  if (!session?.user.emailVerified)
    return { error: messages.household.forbidden };
  try {
    await replaceInboundToken(household.data, session.user.id);
  } catch (error) {
    if (error instanceof BillingError)
      return { error: messages.billing[error.reason] };
    if (error instanceof HouseholdError)
      return { error: messages.household.forbidden };
    throw error;
  }
  revalidatePath(`/households/${household.data}/settings`);
  return { message: messages.inbound.replaced };
}
