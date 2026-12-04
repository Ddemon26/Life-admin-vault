import {
  and,
  asc,
  eq,
  gte,
  inArray,
  isNull,
  lte,
  notExists,
  sql,
} from "drizzle-orm";
import { defaultPreferences, digestDate } from "../../lib/reminders";
import { messages } from "../../messages/en";
import { getRuntimeConfig } from "../config";
import { getDatabase, type Transaction } from "../db/client";
import {
  documents,
  householdMembers,
  notificationPrefs,
  reminderDeliveries,
  reminderDigests,
  reminders,
  users,
} from "../db/schema";
import { sendEmail } from "../email/sender";

const fields = {
  id: reminders.id,
  documentId: reminders.documentId,
  householdId: reminders.householdId,
  date: reminders.eventDate,
  dateField: reminders.dateField,
  title: documents.title,
  role: householdMembers.role,
};

function eligibleDocuments(transaction: Transaction, userId: string) {
  return transaction
    .select(fields)
    .from(reminders)
    .innerJoin(
      documents,
      and(
        eq(documents.householdId, reminders.householdId),
        eq(documents.id, reminders.documentId),
      ),
    )
    .innerJoin(
      householdMembers,
      and(
        eq(householdMembers.householdId, reminders.householdId),
        eq(householdMembers.userId, userId),
      ),
    )
    .$dynamic();
}

const activeDocument = and(
  eq(documents.status, "active"),
  isNull(documents.deletedAt),
  eq(documents.remindersEnabled, true),
);

async function claimDigest(userId: string, localDay: string) {
  return getDatabase().transaction(async (transaction) => {
    const dayEnd = new Date(`${localDay}T23:59:59.999Z`);
    const alreadyClaimed = transaction
      .select({ id: reminderDeliveries.id })
      .from(reminderDeliveries)
      .where(
        and(
          eq(reminderDeliveries.householdId, reminders.householdId),
          eq(reminderDeliveries.reminderId, reminders.id),
          eq(reminderDeliveries.userId, userId),
        ),
      );
    const due = await eligibleDocuments(transaction, userId)
      .where(
        and(
          activeDocument,
          gte(reminders.eventDate, localDay),
          lte(reminders.dueAt, dayEnd),
          notExists(alreadyClaimed),
        ),
      )
      .orderBy(asc(reminders.eventDate), reminders.id);
    if (!due.length) return null;
    const [digest] = await transaction
      .insert(reminderDigests)
      .values({ userId, localDay })
      .onConflictDoNothing({
        target: [reminderDigests.userId, reminderDigests.localDay],
      })
      .returning({ id: reminderDigests.id });
    if (!digest) return null;
    await transaction
      .insert(reminderDeliveries)
      .values(
        due.map(({ householdId, id }) => ({
          householdId,
          reminderId: id,
          userId,
          digestId: digest.id,
        })),
      )
      .onConflictDoNothing({
        target: [
          reminderDeliveries.householdId,
          reminderDeliveries.reminderId,
          reminderDeliveries.userId,
        ],
      });
    return digest.id;
  });
}

async function deliverDigest(
  userId: string,
  digestId: string,
  now: Date,
  send: typeof sendEmail,
) {
  await getDatabase().transaction(async (transaction) => {
    const [account] = await transaction
      .select({ email: users.email })
      .from(users)
      .where(and(eq(users.id, userId), eq(users.emailVerified, true)))
      .for("share");
    if (!account) return;
    const claimed = transaction
      .select({ id: reminderDeliveries.id })
      .from(reminderDeliveries)
      .where(
        and(
          eq(reminderDeliveries.householdId, reminders.householdId),
          eq(reminderDeliveries.reminderId, reminders.id),
          eq(reminderDeliveries.userId, userId),
          eq(reminderDeliveries.digestId, digestId),
        ),
      );
    const due = await eligibleDocuments(transaction, userId)
      .where(and(activeDocument, sql`exists (${claimed})`))
      .orderBy(asc(reminders.eventDate), reminders.id)
      .for("share", { of: [documents, householdMembers] });
    if (!due.length) return;

    const text = messages.reminders;
    const app = getRuntimeConfig().APP_URL;
    const lines = new Map<string, string>();
    for (const item of due) {
      const key = `${item.documentId}:${item.dateField}`;
      if (lines.has(key)) continue;
      const document = new URL(
        `/households/${item.householdId}/documents/${item.documentId}`,
        app,
      );
      const renew = new URL(document);
      renew.searchParams.set("renew", item.dateField);
      const renewalLink = new URL("/login", app);
      renewalLink.searchParams.set("returnTo", renew.pathname + renew.search);
      lines.set(
        key,
        `${text.digestEntry(item.title, text.dateFields[item.dateField], item.date)}\n${document}${item.role === "viewer" ? "" : `\n${text.renewLink} ${renewalLink}`}`,
      );
    }
    await send(
      account.email,
      text.digestSubject,
      `${text.digestIntro}\n\n${[...lines.values()].join("\n\n")}`,
    );
    await transaction
      .update(reminderDigests)
      .set({ sentAt: now, updatedAt: now })
      .where(
        and(
          eq(reminderDigests.id, digestId),
          eq(reminderDigests.userId, userId),
        ),
      );
    const byHousehold = Map.groupBy(due, ({ householdId }) => householdId);
    for (const [householdId, rows] of byHousehold) {
      await transaction
        .update(reminders)
        .set({
          status: "sent",
          sentAt: sql`coalesce(${reminders.sentAt}, ${now.toISOString()}::timestamptz)`,
          updatedAt: now,
        })
        .where(
          and(
            eq(reminders.householdId, householdId),
            inArray(
              reminders.id,
              rows.map(({ id }) => id),
            ),
          ),
        );
    }
  });
}

export async function sendDueReminders(now = new Date(), send = sendEmail) {
  const candidates = await getDatabase()
    .select({
      userId: users.id,
      emailEnabled: notificationPrefs.emailEnabled,
      digestHour: notificationPrefs.digestHour,
      timezone: notificationPrefs.timezone,
    })
    .from(users)
    .leftJoin(notificationPrefs, eq(users.id, notificationPrefs.userId))
    .where(eq(users.emailVerified, true));
  for (const candidate of candidates) {
    if (candidate.emailEnabled === false) continue;
    const date = digestDate(
      now,
      candidate.timezone ?? defaultPreferences.timezone,
      candidate.digestHour ?? defaultPreferences.digestHour,
    );
    if (!date) continue;
    try {
      const digestId = await claimDigest(candidate.userId, date);
      if (digestId) await deliverDigest(candidate.userId, digestId, now, send);
    } catch {
      // A committed claim is left in place when SMTP's delivery outcome is uncertain.
      console.error("A scheduled reminder digest could not be sent.");
    }
  }
}
