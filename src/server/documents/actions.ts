"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { documentFields } from "@/lib/documents";
import type { FormState } from "@/lib/forms";
import { keyDateFields, reminderDate, reminderOffsets } from "@/lib/reminders";
import { messages } from "@/messages/en";
import { getSession } from "../auth/auth";
import { requestIp } from "../auth/rate-limit";
import { BillingError } from "../billing/entitlements";
import { HouseholdError } from "../households/access";
import {
  changeDocumentState,
  DocumentUnavailable,
  editDocument,
  updateDocumentReminders,
  uploadDocument,
} from "./mutations";
import { InvalidUpload } from "./validation";

const documentIds = z.object({ householdId: z.uuid(), documentId: z.uuid() });

export async function saveDocumentReminders(
  _previous: FormState,
  data: FormData,
): Promise<FormState> {
  const ids = documentIds.safeParse(Object.fromEntries(data));
  const raw = data.get("offsets");
  if (!ids.success || typeof raw !== "string" || raw.length > 80)
    return { error: messages.common.invalid };
  const offsets = reminderOffsets.safeParse(
    raw
      .split(",")
      .map((item) => (/^\s*\d+\s*$/.test(item) ? Number(item) : NaN)),
  );
  if (!offsets.success) return { error: messages.common.invalid };
  const { householdId, documentId } = ids.data;
  const actor = await getActor(householdId);
  if (!actor) return { error: messages.household.forbidden };
  try {
    await updateDocumentReminders(actor, documentId, {
      remindersEnabled: data.get("enabled") === "on",
      reminderOffsets: offsets.data,
    });
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(paths(householdId, documentId).document);
  return { message: messages.common.saved };
}

export async function saveRenewal(
  _previous: FormState,
  data: FormData,
): Promise<FormState> {
  const input = documentIds
    .extend({ dateField: z.enum(keyDateFields), date: reminderDate })
    .safeParse(Object.fromEntries(data));
  if (!input.success) return { error: messages.common.invalid };
  const { householdId, documentId, dateField, date } = input.data;
  const actor = await getActor(householdId);
  if (!actor) return { error: messages.household.forbidden };
  try {
    await updateDocumentReminders(actor, documentId, { dateField, date });
  } catch (error) {
    return errorState(error);
  }
  const urls = paths(householdId, documentId);
  revalidatePath(urls.household);
  revalidatePath(urls.browse);
  revalidatePath(urls.document);
  redirect(urls.document);
}

async function getActor(householdId: string) {
  const session = await getSession();
  if (!session?.user.emailVerified) return null;
  return {
    householdId,
    userId: session.user.id,
    ip: requestIp(await headers()),
  };
}

function errorState(error: unknown): FormState {
  if (error instanceof BillingError)
    return { error: messages.billing[error.reason] };
  if (error instanceof InvalidUpload)
    return { error: messages.documents[error.reason] };
  if (error instanceof HouseholdError)
    return { error: messages.household.forbidden };
  if (error instanceof DocumentUnavailable)
    return { error: messages.documents.unavailable };
  console.error("A document operation could not be completed.");
  return { error: messages.common.error };
}

function paths(householdId: string, documentId: string) {
  const household = `/households/${householdId}`;
  const browse = `${household}/documents`;
  return { household, browse, document: `${browse}/${documentId}` };
}

export async function createDocument(
  _previous: FormState,
  data: FormData,
): Promise<FormState> {
  const input = z
    .object({ householdId: z.uuid(), title: z.string().trim().min(1).max(200) })
    .safeParse(Object.fromEntries(data));
  if (!input.success) return { error: messages.common.invalid };
  const actor = await getActor(input.data.householdId);
  if (!actor) return { error: messages.household.forbidden };
  const files = [...data.getAll("files"), ...data.getAll("camera")].filter(
    (item): item is File => item instanceof File && item.size > 0,
  );

  let id: string;
  try {
    id = await uploadDocument(actor, input.data.title, files);
  } catch (error) {
    return errorState(error);
  }
  const urls = paths(actor.householdId, id);
  revalidatePath(urls.household);
  revalidatePath(urls.browse);
  redirect(urls.document);
}

export async function saveDocument(
  _previous: FormState,
  data: FormData,
): Promise<FormState> {
  const values = Object.fromEntries(data);
  const ids = documentIds.safeParse(values);
  const fields = documentFields.safeParse(values);
  if (!ids.success || !fields.success)
    return { error: messages.common.invalid };
  const { householdId, documentId } = ids.data;
  const actor = await getActor(householdId);
  if (!actor) return { error: messages.household.forbidden };
  try {
    await editDocument(actor, documentId, fields.data);
  } catch (error) {
    return errorState(error);
  }
  const urls = paths(householdId, documentId);
  revalidatePath(urls.household);
  revalidatePath(urls.browse);
  revalidatePath(urls.document);
  return { message: messages.common.saved };
}

export async function setDocumentState(
  _previous: FormState,
  data: FormData,
): Promise<FormState> {
  const input = documentIds
    .extend({ action: z.enum(["archive", "restore", "delete"]) })
    .safeParse(Object.fromEntries(data));
  if (!input.success) return { error: messages.common.invalid };
  const { householdId, documentId, action } = input.data;
  const actor = await getActor(householdId);
  if (!actor) return { error: messages.household.forbidden };
  try {
    await changeDocumentState(actor, documentId, action);
  } catch (error) {
    return errorState(error);
  }
  const urls = paths(householdId, documentId);
  revalidatePath(urls.household);
  revalidatePath(urls.browse);
  revalidatePath(urls.document);
  if (action === "delete") redirect(urls.browse);
  return { message: messages.common.saved };
}
