import { randomBytes } from "node:crypto";
import { and, asc, eq, gte, isNull } from "drizzle-orm";
import { getDatabase } from "../db/client";
import { guardHouseholdWrite } from "../billing/entitlements";
import {
  calendarFeeds,
  documents,
  householdMembers,
  households,
  users,
} from "../db/schema";
import { lockMembership } from "../households/access";
import { formatCalendar } from "./calendar-format";

export async function getCalendarToken(householdId: string, userId: string) {
  const [row] = await getDatabase()
    .select({ token: calendarFeeds.secretToken })
    .from(calendarFeeds)
    .where(
      and(
        eq(calendarFeeds.householdId, householdId),
        eq(calendarFeeds.userId, userId),
      ),
    );
  return row?.token ?? null;
}

export async function editCalendarFeed(
  householdId: string,
  userId: string,
  action: "generate" | "revoke",
) {
  await getDatabase().transaction(async (transaction) => {
    await lockMembership(transaction, householdId, userId, [
      "owner",
      "adult",
      "viewer",
    ]);
    if (action === "revoke") {
      await transaction
        .delete(calendarFeeds)
        .where(
          and(
            eq(calendarFeeds.householdId, householdId),
            eq(calendarFeeds.userId, userId),
          ),
        );
    } else {
      await guardHouseholdWrite(transaction, householdId);
      const secretToken = randomBytes(32).toString("base64url");
      await transaction
        .insert(calendarFeeds)
        .values({ householdId, userId, secretToken })
        .onConflictDoUpdate({
          target: [calendarFeeds.householdId, calendarFeeds.userId],
          set: { secretToken, updatedAt: new Date() },
        });
    }
  });
}

export async function getCalendar(
  token: string,
  today: string,
  expiryTitle: (title: string) => string,
) {
  return getDatabase().transaction(async (transaction) => {
    const [feed] = await transaction
      .select({ householdId: calendarFeeds.householdId, name: households.name })
      .from(calendarFeeds)
      .innerJoin(
        householdMembers,
        and(
          eq(calendarFeeds.householdId, householdMembers.householdId),
          eq(calendarFeeds.userId, householdMembers.userId),
        ),
      )
      .innerJoin(users, eq(users.id, calendarFeeds.userId))
      .innerJoin(households, eq(households.id, calendarFeeds.householdId))
      .where(
        and(
          eq(calendarFeeds.secretToken, token),
          eq(users.emailVerified, true),
        ),
      )
      .for("share", { of: [calendarFeeds, householdMembers] });
    if (!feed) return null;
    const events = await transaction
      .select({
        id: documents.id,
        title: documents.title,
        date: documents.expiryDate,
        updatedAt: documents.updatedAt,
      })
      .from(documents)
      .where(
        and(
          eq(documents.householdId, feed.householdId),
          eq(documents.status, "active"),
          isNull(documents.deletedAt),
          gte(documents.expiryDate, today),
        ),
      )
      .orderBy(asc(documents.expiryDate), documents.id);
    return formatCalendar(
      feed.name,
      events.flatMap((event) =>
        event.date
          ? [{ ...event, date: event.date, title: expiryTitle(event.title) }]
          : [],
      ),
    );
  });
}
