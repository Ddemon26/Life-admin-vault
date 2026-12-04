import { sql } from "drizzle-orm";
import { getDatabase } from "./db/client";
import { getStorage } from "./storage";

async function runHealthChecks() {
  const [database, storage] = await Promise.allSettled([
    Promise.resolve().then(() => getDatabase().execute(sql`select 1`)),
    Promise.resolve().then(() => getStorage().check()),
  ]);

  const checks = {
    database:
      database.status === "fulfilled"
        ? ("ok" as const)
        : ("unavailable" as const),
    storage:
      storage.status === "fulfilled"
        ? ("ok" as const)
        : ("unavailable" as const),
  };
  return { ok: checks.database === "ok" && checks.storage === "ok", checks };
}

let current: ReturnType<typeof runHealthChecks> | undefined;
let validUntil = 0;

export function getHealth() {
  if (!current || Date.now() >= validUntil) {
    validUntil = Infinity;
    current = runHealthChecks().finally(() => {
      validUntil = Date.now() + 3_000;
    });
  }
  return current;
}
