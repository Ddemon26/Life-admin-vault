import { getBillingConfig } from "@/server/billing/config";
import { getStripe } from "@/server/billing/stripe";
import {
  handleStripeWebhook,
  InvalidStripeSignature,
} from "@/server/billing/webhook";
import { readWebhookBody, WebhookTooLarge } from "@/server/inbound/protocol";

export async function POST(request: Request) {
  const config = getBillingConfig();
  const headers = { "Cache-Control": "no-store" };
  if (!config) return new Response(null, { status: 404, headers });
  const signature = request.headers.get("stripe-signature");
  if (!signature) return new Response(null, { status: 400, headers });
  try {
    const stripe = await getStripe();
    if (!stripe) return new Response(null, { status: 404, headers });
    await handleStripeWebhook(
      stripe,
      config,
      await readWebhookBody(request, 1024 * 1024),
      signature,
    );
    return new Response(null, { status: 204, headers });
  } catch (error) {
    if (error instanceof InvalidStripeSignature)
      return new Response(null, { status: 400, headers });
    if (error instanceof WebhookTooLarge)
      return new Response(null, { status: 413, headers });
    console.error("A Stripe webhook could not be processed.");
    return new Response(null, { status: 503, headers });
  }
}
