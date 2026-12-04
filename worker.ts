import {
  indexDocument,
  purgeDeletedDocuments,
} from "./src/server/jobs/documents";
import {
  extractQueue,
  purgeQueue,
  reminderQueue,
  startBoss,
  type ExtractJob,
} from "./src/server/jobs/queue";
import { sendDueReminders } from "./src/server/reminders/digest";

const boss = await startBoss(true);
await boss.work<ExtractJob>(extractQueue, async ([job]) =>
  indexDocument(job.data),
);
await boss.work(purgeQueue, purgeDeletedDocuments);
await boss.schedule(purgeQueue, "17 2 * * *");
await boss.work(reminderQueue, () => sendDueReminders());
await boss.schedule(reminderQueue, "0 * * * *");
console.info("Background worker ready.");

function stop() {
  void boss.stop().catch(() => {
    console.error("The background worker could not shut down cleanly.");
    process.exit(1);
  });
}

process.once("SIGINT", stop);
process.once("SIGTERM", stop);
