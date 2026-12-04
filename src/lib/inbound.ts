import { z } from "zod";
import { maxFileSize } from "./documents";
import { emailAddress } from "./forms";

export const inboxToken = /^[a-f0-9]{32}$/;
export const maxEmailBytes = maxFileSize;
const maxEncodedBytes = Math.ceil(maxEmailBytes / 3) * 4;
export const maxWebhookBytes = maxEncodedBytes + 96_000;

export const inboundEnvelope = z.strictObject({
  messageId: z.string().trim().min(1).max(255),
  from: emailAddress,
  to: emailAddress,
  subject: z.string().trim().max(200).optional(),
  attachments: z
    .array(
      z.strictObject({
        content: z
          .string()
          .min(4)
          .max(maxEncodedBytes)
          .refine(
            (value) =>
              value.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(value),
          ),
      }),
    )
    .min(1)
    .max(10),
});

export function decodedLength(base64: string) {
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return (base64.length * 3) / 4 - padding;
}
