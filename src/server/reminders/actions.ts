"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { FormState } from "@/lib/forms";
import { digestHour, timeZone } from "@/lib/reminders";
import { messages } from "@/messages/en";
import { getSession } from "../auth/auth";
import { BillingError } from "../billing/entitlements";
import { HouseholdError } from "../households/access";
import { editCalendarFeed } from "./calendar";
import { editReminderPreferences } from "./schedule";

export async function savePreferences(
  _previous: FormState,
  data: FormData,
): Promise<FormState> {
  const input = z
    .object({
      householdId: z.uuid(),
      digestHour: z.coerce.number().pipe(digestHour),
      timezone: timeZone,
    })
    .safeParse(Object.fromEntries(data));
  if (!input.success) return { error: messages.common.invalid };
  const session = await getSession();
  if (!session?.user.emailVerified)
    return { error: messages.household.forbidden };
  const { householdId, ...settings } = input.data;
  await editReminderPreferences(session.user.id, {
    ...settings,
    emailEnabled: data.get("emailEnabled") === "on",
  });
  revalidatePath(`/households/${householdId}/settings`);
  return { message: messages.common.saved };
}

export async function changeCalendarFeed(
  _previous: FormState,
  data: FormData,
): Promise<FormState> {
  const input = z
    .object({ householdId: z.uuid(), action: z.enum(["generate", "revoke"]) })
    .safeParse(Object.fromEntries(data));
  if (!input.success) return { error: messages.common.invalid };
  const session = await getSession();
  if (!session?.user.emailVerified)
    return { error: messages.household.forbidden };
  try {
    await editCalendarFeed(
      input.data.householdId,
      session.user.id,
      input.data.action,
    );
  } catch (error) {
    if (error instanceof BillingError)
      return { error: messages.billing[error.reason] };
    if (error instanceof HouseholdError)
      return { error: messages.household.forbidden };
    throw error;
  }
  revalidatePath(`/households/${input.data.householdId}/settings`);
  return { message: messages.common.saved };
}
