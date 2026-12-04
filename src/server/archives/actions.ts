"use server";

import { z } from "zod";
import { messages } from "@/messages/en";
import { getSession } from "../auth/auth";
import { BillingError } from "../billing/entitlements";
import { HouseholdError } from "../households/access";
import { ArchiveError } from "./errors";
import { createImportGrant } from "./grant";
import { verifyImportTarget } from "./import";

export async function authorizeVaultImport(householdId: string) {
  if (!z.uuid().safeParse(householdId).success)
    return { error: messages.common.invalid };
  const session = await getSession();
  if (!session?.user.emailVerified)
    return { error: messages.archives.forbidden };
  try {
    await verifyImportTarget(householdId, session.user.id);
    return { grant: createImportGrant(session.user.id, householdId) };
  } catch (error) {
    if (error instanceof BillingError)
      return { error: messages.billing[error.reason] };
    if (error instanceof ArchiveError)
      return { error: messages.archives[error.reason] };
    if (error instanceof HouseholdError)
      return { error: messages.archives.forbidden };
    return { error: messages.common.error };
  }
}
