import { and, eq, inArray } from "drizzle-orm";
import {
  defaultPreferences,
  dueDate,
  keyDateFields,
  type KeyDates,
} from "../../lib/reminders";
import { getDatabase, type Transaction } from "../db/client";
import { notificationPrefs, reminders } from "../db/schema";

export type ReminderSettings = {
  remindersEnabled: boolean;
  reminderOffsets: number[];
};

export async function syncReminders(
  transaction: Transaction,
  householdId: string,
  documentId: string,
  dates: KeyDates,
  settings: ReminderSettings,
) {
  const scope = and(
    eq(reminders.householdId, householdId),
    eq(reminders.documentId, documentId),
  );
  const existing = await transaction
    .select({
      id: reminders.id,
      field: reminders.dateField,
      days: reminders.offsetDays,
      date: reminders.eventDate,
    })
    .from(reminders)
    .where(scope);
  const desired = new Map<string, typeof reminders.$inferInsert>();
  if (settings.remindersEnabled) {
    for (const dateField of keyDateFields) {
      const eventDate = dates[dateField];
      if (!eventDate) continue;
      for (const offsetDays of settings.reminderOffsets) {
        desired.set(`${dateField}/${offsetDays}/${eventDate}`, {
          householdId,
          documentId,
          dateField,
          offsetDays,
          eventDate,
          dueAt: new Date(`${dueDate(eventDate, offsetDays)}T00:00:00Z`),
        });
      }
    }
  }

  const removed = existing.filter(
    (row) => !desired.delete(`${row.field}/${row.days}/${row.date}`),
  );
  if (removed.length)
    await transaction.delete(reminders).where(
      and(
        scope,
        inArray(
          reminders.id,
          removed.map(({ id }) => id),
        ),
      ),
    );
  if (desired.size)
    await transaction.insert(reminders).values([...desired.values()]);
}

export async function getReminderPreferences(userId: string) {
  const [prefs] = await getDatabase()
    .select({
      emailEnabled: notificationPrefs.emailEnabled,
      digestHour: notificationPrefs.digestHour,
      timezone: notificationPrefs.timezone,
    })
    .from(notificationPrefs)
    .where(eq(notificationPrefs.userId, userId));
  return prefs ?? defaultPreferences;
}

export async function editReminderPreferences(
  userId: string,
  preferences: typeof defaultPreferences,
) {
  await getDatabase()
    .insert(notificationPrefs)
    .values({ ...preferences, userId })
    .onConflictDoUpdate({
      target: notificationPrefs.userId,
      set: { ...preferences, updatedAt: new Date() },
    });
}
