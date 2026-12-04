import { z } from "zod";

export const keyDateFields = [
  "issueDate",
  "expiryDate",
  "renewalDate",
] as const;
export type KeyDateField = (typeof keyDateFields)[number];
export type KeyDates = Record<KeyDateField, string | null>;

export const defaultOffsets = [90, 30, 7];
export const reminderOffsets = z
  .array(z.number().int().min(0).max(3650))
  .min(1)
  .max(10)
  .transform((values) => [...new Set(values)].sort((a, b) => b - a));
export const reminderDate = z.iso.date();
export const digestHour = z.number().int().min(0).max(23);
export const defaultPreferences = {
  emailEnabled: true,
  digestHour: 9,
  timezone: "UTC",
};

export const reminderReturnPath = z
  .string()
  .regex(
    /^\/households\/[a-f0-9-]{36}\/documents\/[a-f0-9-]{36}\?renew=(?:issueDate|expiryDate|renewalDate)$/,
  );

export const timeZone = z
  .string()
  .trim()
  .min(1)
  .max(75)
  .transform((timezone, context) => {
    try {
      return new Intl.DateTimeFormat("en", {
        timeZone: timezone,
      }).resolvedOptions().timeZone;
    } catch {
      context.addIssue({ code: "custom", message: "Unknown timezone" });
      return z.NEVER;
    }
  });

const day = 86_400_000;
const hour = 3_600_000;

export function dueDate(eventDate: string, offsetDays: number) {
  return new Date(Date.parse(`${eventDate}T00:00:00Z`) - offsetDays * day)
    .toISOString()
    .slice(0, 10);
}

function localClock(now: Date, timezone: string) {
  const format = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(
    format.formatToParts(now).map(({ type, value }) => [type, value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour),
  };
}

export function digestDate(now: Date, timezone: string, targetHour: number) {
  const current = localClock(now, timezone);
  if (current.hour === targetHour) return current.date;
  const preceding = localClock(new Date(now.getTime() - hour), timezone);
  // The clock can jump over the configured hour during daylight saving changes.
  if (
    preceding.date === current.date &&
    preceding.hour < targetHour &&
    current.hour > targetHour
  )
    return current.date;
  return null;
}
