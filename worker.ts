import {
  indexDocument,
  purgeDeletedDocuments,
} from "./src/server/jobs/documents";
import { forwardInboundAttachments } from "./src/server/jobs/inbound";
import {
  extractQueue,
  inboundQueue,
  purgeQueue,
  reminderQueue,
  startBoss,
  type ExtractJob,
  type InboundJob,
} from "./src/server/jobs/queue";
import { sendDueReminders } from "./src/server/reminders/digest";

const boss = await startBoss(true);
await boss.work<ExtractJob>(extractQueue, async ([job]) =>
  indexDocument(job.data),
);
await boss.work(purgeQueue, purgeDeletedDocuments);
await boss.work<InboundJob>(inboundQueue, async ([job]) =>
  forwardInboundAttachments(boss, job.data),
);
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
