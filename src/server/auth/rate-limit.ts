import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { lt, sql } from "drizzle-orm";
import { getRuntimeConfig } from "../config";
import { getDatabase } from "../db/client";
import { authRateLimits } from "../db/schema";

export function requestIp(headers: Headers) {
  const address = headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  return address && isIP(address) ? address : null;
}

const windowMs = 15 * 60 * 1_000;

export async function allowAuthRequest(
  action: string,
  email: string,
  headers: Headers,
) {
  return allowRequest(action, [
    [`client:${requestIp(headers) ?? "unknown"}`, 25],
    [`email:${email}`, 8],
  ]);
}

export async function allowRequest(
  action: string,
  limits: ReadonlyArray<readonly [identifier: string, limit: number]>,
) {
  const now = new Date();
  const closesAt = new Date(now.getTime() + windowMs);
  const database = getDatabase();
  const secret = getRuntimeConfig().AUTH_SECRET;

  // Counter updates are atomic across workers and multiple web instances.
  for (const [identifier, limit] of limits) {
    const key = createHmac("sha256", secret)
      .update(`${action}:${identifier}`)
      .digest("hex");
    const [counter] = await database
      .insert(authRateLimits)
      .values({ key, closesAt, requests: 1 })
      .onConflictDoUpdate({
        target: authRateLimits.key,
        set: {
          closesAt: sql`case when ${authRateLimits.closesAt} <= ${now.toISOString()}::timestamptz then excluded.closes_at else ${authRateLimits.closesAt} end`,
          requests: sql`case when ${authRateLimits.closesAt} <= ${now.toISOString()}::timestamptz then 1 else least(${authRateLimits.requests} + 1, ${limit + 1}) end`,
          updatedAt: now,
        },
      })
      .returning({ requests: authRateLimits.requests });
    if (counter.requests > limit) return false;
  }

  // Periodically remove expired counters during ordinary auth traffic.
  if (Math.random() < 0.01)
    await database
      .delete(authRateLimits)
      .where(lt(authRateLimits.closesAt, now));
  return true;
}
