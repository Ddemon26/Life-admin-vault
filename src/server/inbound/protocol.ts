import { createHmac, timingSafeEqual } from "node:crypto";
import { maxWebhookBytes } from "../../lib/inbound";

export class WebhookTooLarge extends Error {}

export async function readWebhookBody(
  request: Request,
  maxBytes = maxWebhookBytes,
) {
  if (Number(request.headers.get("content-length")) > maxBytes)
    throw new WebhookTooLarge();
  if (!request.body) return Buffer.alloc(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > maxBytes) {
        await reader.cancel();
        throw new WebhookTooLarge();
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks, length);
  } finally {
    reader.releaseLock();
  }
}

export function signedHeaders(headers: Headers, now: number) {
  const timestamp = headers.get("x-life-vault-timestamp") ?? "";
  const signature = headers.get("x-life-vault-signature") ?? "";
  if (
    !/^\d{10}$/.test(timestamp) ||
    Math.abs(Number(timestamp) * 1_000 - now) > 300_000 ||
    !/^sha256=[a-f0-9]{64}$/i.test(signature)
  )
    return null;
  return { timestamp, signature: Buffer.from(signature.slice(7), "hex") };
}

export function verifyWebhook(
  body: Buffer,
  headers: NonNullable<ReturnType<typeof signedHeaders>>,
  secret: string,
) {
  const expected = createHmac("sha256", secret)
    .update(`${headers.timestamp}.`)
    .update(body)
    .digest();
  return timingSafeEqual(expected, headers.signature);
}
