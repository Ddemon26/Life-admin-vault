import type Stripe from "stripe";
import { getBillingConfig } from "./config";

let client: Stripe | undefined;

export async function getStripe() {
  const config = getBillingConfig();
  if (!config) return null;
  if (!client) {
    const { default: Stripe } = await import("stripe");
    client ??= new Stripe(config.secret, {
      telemetry: false,
      timeout: 8_000,
      maxNetworkRetries: 1,
    });
  }
  return client;
}
