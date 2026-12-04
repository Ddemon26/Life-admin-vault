import { createHmac, timingSafeEqual } from "node:crypto";
import { getRuntimeConfig } from "../config";

function sign(userId: string, householdId: string, expires: string) {
  return createHmac("sha256", getRuntimeConfig().AUTH_SECRET)
    .update(`archive-import:v1:${userId}:${householdId}:${expires}`)
    .digest();
}

export function createImportGrant(userId: string, householdId: string) {
  const expires = String(Math.floor(Date.now() / 1_000) + 300);
  return `${expires}.${sign(userId, householdId, expires).toString("base64url")}`;
}

export function verifyImportGrant(
  token: string | null,
  userId: string,
  householdId: string,
) {
  if (!token || !/^\d{10}\.[A-Za-z0-9_-]{43}$/.test(token)) return false;
  const [expires, supplied] = token.split(".");
  if (Number(expires) <= Math.floor(Date.now() / 1_000)) return false;
  return timingSafeEqual(
    sign(userId, householdId, expires),
    Buffer.from(supplied, "base64url"),
  );
}
