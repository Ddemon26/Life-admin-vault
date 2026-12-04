"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { emailAddress, type FormState } from "@/lib/forms";
import { messages } from "@/messages/en";
import { getSession } from "../auth/auth";
import { requestIp } from "../auth/rate-limit";
import { BillingError } from "../billing/entitlements";
import { getRuntimeConfig } from "../config";
import { sendEmail } from "../email/sender";
import { HouseholdError } from "./access";
import {
  acceptInvite,
  createInvite,
  inviteToken,
  savePerson,
  updateMember,
} from "./queries";

const role = z.enum(["adult", "viewer"]);
const text = messages.household;

function errorState(error: unknown): FormState {
  if (error instanceof BillingError)
    return { error: messages.billing[error.reason] };
  if (error instanceof HouseholdError) {
    const message =
      error.reason === "inviteInvalid"
        ? text.acceptInvalid
        : text[error.reason];
    return { error: message };
  }
  console.error("A household change could not be saved.");
  return { error: messages.common.error };
}

export async function inviteMember(
  _previous: FormState,
  data: FormData,
): Promise<FormState> {
  const input = z
    .object({ householdId: z.uuid(), email: emailAddress, role })
    .safeParse(Object.fromEntries(data));
  if (!input.success) return { error: messages.common.invalid };
  const session = await getSession();
  if (!session?.user.emailVerified) return { error: text.forbidden };

  try {
    const invite = await createInvite({
      ...input.data,
      actorId: session.user.id,
    });
    const link = new URL(
      `/invite/${invite.rawToken}`,
      getRuntimeConfig().APP_URL,
    );
    try {
      await sendEmail(
        input.data.email,
        text.inviteEmail.subject,
        `${text.inviteEmail.text(invite.householdName)}\n\n${link}`,
      );
    } catch {
      return { error: text.inviteDeliveryError };
    }
    return { message: text.inviteSent };
  } catch (error) {
    return errorState(error);
  }
}

export async function joinHousehold(
  _previous: FormState,
  data: FormData,
): Promise<FormState> {
  const token = inviteToken.safeParse(data.get("token"));
  if (!token.success) return { error: text.acceptInvalid };
  const session = await getSession();
  if (!session?.user.emailVerified) return { error: text.acceptWrongEmail };

  let householdId: string;
  try {
    householdId = await acceptInvite(
      token.data,
      session.user,
      requestIp(await headers()),
    );
  } catch (error) {
    return errorState(error);
  }
  revalidatePath("/households");
  redirect(`/households/${householdId}`);
}

export async function changeMembership(
  _previous: FormState,
  data: FormData,
): Promise<FormState> {
  const input = z
    .object({
      householdId: z.uuid(),
      memberId: z.uuid(),
      role: role.or(z.literal("remove")),
    })
    .safeParse(Object.fromEntries(data));
  if (!input.success) return { error: messages.common.invalid };
  const session = await getSession();
  if (!session?.user.emailVerified) return { error: text.forbidden };

  const { householdId, memberId, role: nextRole } = input.data;
  try {
    await updateMember({
      householdId,
      memberId,
      actorId: session.user.id,
      role: nextRole === "remove" ? null : nextRole,
      ip: requestIp(await headers()),
    });
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(`/households/${householdId}`);
  return { message: messages.common.saved };
}

export async function editPerson(
  _previous: FormState,
  data: FormData,
): Promise<FormState> {
  const input = z
    .object({
      householdId: z.uuid(),
      personId: z.uuid().optional(),
      displayName: z.string().trim().min(1).max(100),
      userId: z
        .uuid()
        .or(z.literal(""))
        .transform((value) => value || null),
    })
    .safeParse(Object.fromEntries(data));
  if (!input.success) return { error: messages.common.invalid };
  const session = await getSession();
  if (!session?.user.emailVerified) return { error: text.forbidden };

  try {
    await savePerson({ ...input.data, actorId: session.user.id });
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(`/households/${input.data.householdId}`);
  return { message: messages.common.saved };
}
