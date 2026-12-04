import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth/minimal";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins/magic-link";
import { headers } from "next/headers";
import { cache } from "react";
import { messages } from "@/messages/en";
import { getRuntimeConfig } from "../config";
import { getDatabase, type Database, type Transaction } from "../db/client";
import { accounts, sessions, users, verifications } from "../db/schema";
import { sendEmail } from "../email/sender";

async function sendAuthEmail(
  to: string,
  template: { subject: string; text: string },
  url: string,
) {
  try {
    await sendEmail(to, template.subject, `${template.text}\n\n${url}`);
  } catch {
    // Responses remain identical for existing and unknown email addresses.
    console.error("An authentication email could not be delivered.");
  }
}

export function createAuth(database: Database | Transaction) {
  const config = getRuntimeConfig();
  return betterAuth({
    baseURL: config.APP_URL,
    secret: config.AUTH_SECRET,
    database: drizzleAdapter(database, {
      provider: "pg",
      schema: {
        user: users,
        account: accounts,
        session: sessions,
        verification: verifications,
      },
    }),
    advanced: {
      database: { generateId: "uuid" },
      ipAddress: { disableIpTracking: true },
    },
    telemetry: { enabled: false },
    logger: { disabled: true },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 12,
      requireEmailVerification: true,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: ({ user, url }) =>
        sendAuthEmail(user.email, messages.auth.resetEmail, url),
    },
    emailVerification: {
      sendOnSignUp: false,
      autoSignInAfterVerification: false,
      sendVerificationEmail: ({ user, url }) =>
        sendAuthEmail(user.email, messages.auth.verificationEmail, url),
    },
    plugins: [
      magicLink({
        disableSignUp: true,
        storeToken: "hashed",
        sendMagicLink: ({ email, url }) =>
          sendAuthEmail(email, messages.auth.signInEmail, url),
      }),
      nextCookies(),
    ],
  });
}

let auth: ReturnType<typeof createAuth> | undefined;

export function getAuth() {
  return (auth ??= createAuth(getDatabase()));
}

export const getSession = cache(async () => {
  return getAuth().api.getSession({ headers: await headers() });
});
