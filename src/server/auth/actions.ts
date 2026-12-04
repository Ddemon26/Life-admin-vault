"use server";

import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { emailAddress, type FormState } from "@/lib/forms";
import { messages } from "@/messages/en";
import { reminderReturnPath } from "@/lib/reminders";
import { getRuntimeConfig } from "../config";
import { getDatabase } from "../db/client";
import { users } from "../db/schema";
import {
  inviteToken,
  isValidInvite,
  provisionHousehold,
} from "../households/queries";
import { createAuth, getAuth } from "./auth";
import { allowAuthRequest } from "./rate-limit";

const text = messages.auth;
const credentials = z.object({
  email: emailAddress,
  password: z.string().min(1).max(128),
});
const newPassword = z.string().min(12).max(128);
const registration = credentials.extend({
  name: z.string().trim().min(1).max(100),
  password: newPassword,
});

function readInvite(data: FormData) {
  const token = inviteToken.safeParse(data.get("invite"));
  return token.success ? token.data : undefined;
}

function landingPath(token: string | undefined, data: FormData) {
  const returnTo = reminderReturnPath.safeParse(data.get("returnTo")).data;
  return token ? `/invite/${token}` : (returnTo ?? "/households");
}

function loginPath(
  token: string | undefined,
  notice: "verified" | "reset" = "verified",
) {
  const parameters = new URLSearchParams({ notice });
  if (token) parameters.set("invite", token);
  return `/login?${parameters.toString()}`;
}

export async function signUp(
  _previous: FormState,
  data: FormData,
): Promise<FormState> {
  const input = registration.safeParse(Object.fromEntries(data));
  if (!input.success) return { error: messages.common.invalid };
  const token = readInvite(data);
  const { email } = input.data;
  const metadata = await headers();
  if (!(await allowAuthRequest("signup", email, metadata)))
    return { error: text.rateLimited };
  if (token && !(await isValidInvite(token, email)))
    return { error: messages.household.acceptWrongEmail };
  if (!token && !getRuntimeConfig().SIGNUPS_ENABLED)
    return { error: text.unavailable };

  try {
    await getDatabase().transaction(async (transaction) => {
      // Use Better Auth on the same transaction as the household and owner membership.
      const signup = await createAuth(transaction).api.signUpEmail({
        body: input.data,
        headers: metadata,
      });
      const [user] = await transaction
        .select({ id: users.id, name: users.name })
        .from(users)
        .where(eq(users.id, signup.user.id));
      // Better Auth returns a synthetic id when the email is already registered.
      if (user) await provisionHousehold(transaction, user);
    });
    await getAuth().api.sendVerificationEmail({
      body: { email, callbackURL: loginPath(token) },
      headers: metadata,
    });
    return { message: text.verifyNotice };
  } catch {
    console.error("An account registration could not be completed.");
    return { error: messages.common.error };
  }
}

export async function signIn(
  _previous: FormState,
  data: FormData,
): Promise<FormState> {
  const input = credentials.safeParse(Object.fromEntries(data));
  if (!input.success) return { error: messages.common.invalid };
  const metadata = await headers();
  if (!(await allowAuthRequest("login", input.data.email, metadata)))
    return { error: text.rateLimited };
  try {
    await getAuth().api.signInEmail({ body: input.data, headers: metadata });
  } catch {
    return { error: text.accessError };
  }
  redirect(landingPath(readInvite(data), data));
}

export async function signOut() {
  await getAuth().api.signOut({ headers: await headers() });
  redirect("/login");
}

export async function sendAccountLink(
  _previous: FormState,
  data: FormData,
): Promise<FormState> {
  const input = z
    .object({
      email: emailAddress,
      purpose: z.enum(["verify", "login", "reset"]),
    })
    .safeParse(Object.fromEntries(data));
  if (!input.success) return { error: messages.common.invalid };
  const { email, purpose } = input.data;
  const token = readInvite(data);
  const metadata = await headers();
  if (!(await allowAuthRequest(`email-${purpose}`, email, metadata)))
    return { error: text.rateLimited };
  const auth = getAuth();

  // Better Auth may distinguish unknown or already verified users from eligible accounts.
  try {
    switch (purpose) {
      case "verify":
        await auth.api.sendVerificationEmail({
          body: { email, callbackURL: loginPath(token) },
          headers: metadata,
        });
        break;
      case "login":
        await auth.api.signInMagicLink({
          body: {
            email,
            callbackURL: landingPath(token, data),
            errorCallbackURL: "/login?notice=expired",
          },
          headers: metadata,
        });
        break;
      case "reset":
        await auth.api.requestPasswordReset({
          body: { email, redirectTo: "/reset-password" },
          headers: metadata,
        });
        break;
    }
  } catch {
    // Present the same instructions for eligible and ineligible addresses.
  }
  return {
    message: {
      verify: text.verifyNotice,
      login: text.emailLinkNotice,
      reset: text.resetNotice,
    }[purpose],
  };
}

export async function resetPassword(
  _previous: FormState,
  data: FormData,
): Promise<FormState> {
  const input = z
    .object({ password: newPassword, token: z.string().min(1).max(256) })
    .safeParse(Object.fromEntries(data));
  if (!input.success) return { error: messages.common.invalid };
  const { token, password } = input.data;
  const metadata = await headers();
  if (!(await allowAuthRequest("reset", token, metadata)))
    return { error: text.rateLimited };
  try {
    await getAuth().api.resetPassword({
      body: { token, newPassword: password },
      headers: metadata,
    });
  } catch {
    return { error: text.expiredLink };
  }
  redirect(loginPath(undefined, "reset"));
}
