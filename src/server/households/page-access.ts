import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { getSession } from "../auth/auth";
import { mayWriteHousehold } from "../billing/entitlements";
import { getHouseholdAccess } from "./access";

export async function requireHousehold(householdId: string) {
  const session = await getSession();
  if (!session?.user.emailVerified) redirect("/login");
  if (!z.uuid().safeParse(householdId).success) notFound();
  const household = await getHouseholdAccess(householdId, session.user.id);
  if (!household) notFound();
  const writable = await mayWriteHousehold(householdId);
  return {
    actor: { householdId, userId: session.user.id },
    household,
    writable,
  };
}
