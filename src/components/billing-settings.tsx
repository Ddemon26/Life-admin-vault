import { hasActiveTerm, planNames, plans } from "@/lib/billing";
import { messages } from "@/messages/en";
import { openBillingPortal, startCheckout } from "@/server/billing/actions";
import { getBillingConfig } from "@/server/billing/config";
import { getSubscription } from "@/server/billing/entitlements";
import { ActionForm } from "./action-form";
import { Card, CardContent } from "./ui/card";

export async function BillingSettings({
  householdId,
  owner,
  checkoutComplete,
}: {
  householdId: string;
  owner: boolean;
  checkoutComplete: boolean;
}) {
  if (!getBillingConfig()) return null;
  const subscription = await getSubscription(householdId);
  const text = messages.billing;
  const active = hasActiveTerm(subscription);
  const canStart =
    !subscription?.stripeSubscriptionId ||
    subscription.status === "canceled" ||
    subscription.status === "incomplete_expired";

  return (
    <section className="mt-7 space-y-3" aria-labelledby="billing-heading">
      <h2 id="billing-heading" className="text-xl font-semibold">
        {text.title}
      </h2>
      <p className="text-muted-foreground">{text.description}</p>
      <Card>
        <CardContent className="space-y-4">
          <dl className="space-y-2">
            <div className="flex justify-between gap-3">
              <dt>{text.status}</dt>
              <dd className="font-medium">
                {text.statuses[subscription?.status ?? "none"]}
              </dd>
            </div>
            {subscription?.plan && (
              <div className="flex justify-between gap-3">
                <dt>{text.plan}</dt>
                <dd className="font-medium">{text.plans[subscription.plan]}</dd>
              </div>
            )}
          </dl>
          {checkoutComplete && !active && (
            <p role="status">{text.checkoutPending}</p>
          )}
          {!active && (
            <p className="rounded-lg bg-warning-surface p-3 text-sm text-warning">
              {text.billingReadOnly}
            </p>
          )}
          {!owner && (
            <p className="text-sm text-muted-foreground">{text.inviteOwner}</p>
          )}
          {owner && subscription?.stripeCustomerId && (
            <ActionForm
              action={openBillingPortal}
              label={text.portal}
              secondary
            >
              <input type="hidden" name="householdId" value={householdId} />
            </ActionForm>
          )}
          {owner && canStart && (
            <div className="space-y-4 border-t pt-4">
              {!subscription?.trialUsedAt && <p>{text.trial}</p>}
              <div className="grid gap-3 sm:grid-cols-2">
                {planNames.map((plan) => (
                  <div
                    className="min-w-0 space-y-3 rounded-lg border p-4"
                    key={plan}
                  >
                    <h3 className="font-semibold">{text.plans[plan]}</h3>
                    <p className="text-sm text-muted-foreground">
                      {text.capacity(
                        plans[plan].members,
                        plans[plan].gigabytes,
                      )}
                    </p>
                    <ActionForm action={startCheckout} label={text.checkout}>
                      <input
                        type="hidden"
                        name="householdId"
                        value={householdId}
                      />
                      <input type="hidden" name="plan" value={plan} />
                      <label className="form-field">
                        {text.interval}
                        <select name="interval">
                          <option value="monthly">
                            {text.monthly(plans[plan].monthly)}
                          </option>
                          <option value="yearly">
                            {text.yearly(plans[plan].yearly)}
                          </option>
                        </select>
                      </label>
                    </ActionForm>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
