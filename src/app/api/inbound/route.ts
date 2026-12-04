import { createHash } from "node:crypto";
import {
  decodedLength,
  inboundEnvelope,
  inboxToken,
  maxEmailBytes,
} from "@/lib/inbound";
import { messages } from "@/messages/en";
import { allowRequest, requestIp } from "@/server/auth/rate-limit";
import { BillingError } from "@/server/billing/entitlements";
import { getRuntimeConfig } from "@/server/config";
import {
  DocumentUnavailable,
  uploadInboundDocuments,
} from "@/server/documents/mutations";
import { InvalidUpload } from "@/server/documents/validation";
import { HouseholdError } from "@/server/households/access";
import { inboundSender } from "@/server/inbound/access";
import {
  readWebhookBody,
  signedHeaders,
  verifyWebhook,
  WebhookTooLarge,
} from "@/server/inbound/protocol";

const headers = { "Cache-Control": "no-store" };

function empty(status: number) {
  return new Response(null, { status, headers });
}

export async function POST(request: Request) {
  const { INBOUND_EMAIL_DOMAIN: domain, INBOUND_WEBHOOK_SECRET: secret } =
    getRuntimeConfig();
  if (!domain || !secret) return empty(404);
  const signature = signedHeaders(request.headers, Date.now());
  if (!signature) return empty(401);
  const ip = requestIp(request.headers);
  if (!(await allowRequest("inbound-attempt", [[ip ?? "unknown", 120]])))
    return empty(429);
  if (
    request.headers.get("content-type")?.split(";")[0].trim() !==
    "application/json"
  )
    return empty(415);

  let body: Buffer;
  try {
    body = await readWebhookBody(request);
  } catch (error) {
    return empty(error instanceof WebhookTooLarge ? 413 : 400);
  }
  if (!verifyWebhook(body, signature, secret)) return empty(401);
  let json: unknown;
  try {
    json = JSON.parse(body.toString("utf8"));
  } catch {
    return empty(400);
  }
  const result = inboundEnvelope.safeParse(json);
  if (!result.success) return empty(422);
  const { messageId, from, to, subject, attachments } = result.data;
  if (
    attachments.reduce((sum, item) => sum + decodedLength(item.content), 0) >
    maxEmailBytes
  )
    return empty(413);
  const [token, addressDomain] = to.split("@");
  if (addressDomain !== domain || !inboxToken.test(token)) return empty(404);
  const sender = await inboundSender(token, from);
  if (!sender) return empty(403);
  if (!(await allowRequest("inbound-confirmed", [[sender.householdId, 40]])))
    return empty(429);

  const title = subject || messages.inbound.untitled;
  const uploads = attachments.map(({ content }, index) => ({
    title:
      attachments.length === 1
        ? title
        : messages.inbound.attachmentTitle(title, index + 1),
    pages: [new File([Buffer.from(content, "base64")], "attachment")],
  }));
  try {
    const ids = await uploadInboundDocuments({ ...sender, ip }, uploads, {
      token,
      messageKey: createHash("sha256").update(messageId).digest("hex"),
    });
    return Response.json(
      { accepted: ids.length, duplicate: ids.length === 0 },
      { status: 202, headers },
    );
  } catch (error) {
    if (error instanceof InvalidUpload) return empty(422);
    if (error instanceof BillingError)
      return empty(error.reason === "storageLimit" ? 413 : 403);
    if (error instanceof DocumentUnavailable || error instanceof HouseholdError)
      return empty(403);
    console.error("A signed inbound delivery could not be accepted.");
    return empty(503);
  }
}
