import { and, eq, isNull } from "drizzle-orm";
import type { PgBoss } from "pg-boss";
import { getDatabase } from "../db/client";
import { inboundMessages } from "../db/schema";
import { queueExtraction, type InboundJob } from "./queue";

export async function forwardInboundAttachments(
  boss: PgBoss,
  { householdId, messageId }: InboundJob,
) {
  await getDatabase().transaction(async (transaction) => {
    const queuedAt = new Date();
    const [message] = await transaction
      .update(inboundMessages)
      .set({ queuedAt, updatedAt: queuedAt })
      .where(
        and(
          eq(inboundMessages.householdId, householdId),
          eq(inboundMessages.id, messageId),
          isNull(inboundMessages.queuedAt),
        ),
      )
      .returning({ documentIds: inboundMessages.documentIds });
    if (!message) return;
    for (const documentId of message.documentIds)
      await queueExtraction(boss, transaction, { householdId, documentId });
  });
}
