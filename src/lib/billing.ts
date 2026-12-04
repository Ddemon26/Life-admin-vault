export const planNames = ["personal", "family"] as const;
export const billingIntervals = ["monthly", "yearly"] as const;
export const subscriptionStatuses = [
  "none",
  "trialing",
  "active",
  "past_due",
  "canceled",
  "unpaid",
  "incomplete",
  "incomplete_expired",
  "paused",
] as const;
export type PlanName = (typeof planNames)[number];
export type BillingInterval = (typeof billingIntervals)[number];

export const trialDays = 14;
export const plans = {
  personal: { members: 1, gigabytes: 10, monthly: 4, yearly: 36 },
  family: { members: 6, gigabytes: 50, monthly: 8, yearly: 72 },
} as const;

export function hasActiveTerm(
  subscription: { status: string; currentPeriodEnd: Date | null } | undefined,
  now = new Date(),
) {
  return Boolean(
    subscription &&
    (subscription.status === "active" || subscription.status === "trialing") &&
    subscription.currentPeriodEnd &&
    subscription.currentPeriodEnd > now,
  );
}
