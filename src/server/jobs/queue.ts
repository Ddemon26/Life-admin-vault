import { sql } from "drizzle-orm";
import { fromDrizzle, PgBoss } from "pg-boss";
import { getRuntimeConfig } from "../config";
import type { Transaction } from "../db/client";

export const extractQueue = "extract";
export const purgeQueue = "purge-deleted";
export const reminderQueue = "reminders";
export type ExtractJob = { householdId: string; documentId: string };

export async function startBoss(worker: boolean) {
  const boss = new PgBoss({
    connectionString: getRuntimeConfig().DATABASE_URL,
    schedule: worker,
    supervise: worker,
  });
  boss.on("error", () =>
    console.error("The background queue reported an error."),
  );
  try {
    await boss.start({ attempts: 3 });
    await boss.createQueue(extractQueue);
    if (worker) {
      await boss.createQueue(purgeQueue);
      await boss.createQueue(reminderQueue);
    }
    return boss;
  } catch (error) {
    await boss.stop().catch(() => {});
    throw error;
  }
}

let producer: Promise<PgBoss> | undefined;

export function getQueueProducer() {
  return (producer ??= startBoss(false).catch((error: unknown) => {
    producer = undefined;
    throw error;
  }));
}

export async function queueExtraction(
  boss: PgBoss,
  transaction: Transaction,
  job: ExtractJob,
) {
  const id = await boss.send(extractQueue, job, {
    db: fromDrizzle(transaction, sql),
    retryLimit: 3,
    retryBackoff: true,
  });
  if (!id) throw new Error("The extraction job could not be queued.");
}
