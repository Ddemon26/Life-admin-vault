import { getRuntimeConfig } from "../config";

export function getBillingConfig() {
  const config = getRuntimeConfig();
  if (!config.BILLING_ENABLED) return null;
  return {
    appUrl: config.APP_URL,
    secret: config.STRIPE_SECRET_KEY!,
    webhookSecret: config.STRIPE_WEBHOOK_SECRET!,
    prices: {
      personal: {
        monthly: config.STRIPE_PRICE_PERSONAL_MONTHLY!,
        yearly: config.STRIPE_PRICE_PERSONAL_YEARLY!,
      },
      family: {
        monthly: config.STRIPE_PRICE_FAMILY_MONTHLY!,
        yearly: config.STRIPE_PRICE_FAMILY_YEARLY!,
      },
    },
  };
}

export type BillingConfig = NonNullable<ReturnType<typeof getBillingConfig>>;
