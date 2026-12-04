# Hosted billing

`BILLING_ENABLED` defaults to `false`. In that mode, Life Vault has no plan limits or billing controls. Enabling billing requires Stripe credentials and four recurring USD prices.

| Plan     | Monthly | Yearly | Members | Storage |
| -------- | ------: | -----: | ------: | ------: |
| Personal |      $4 |    $36 |       1 |   10 GB |
| Family   |      $8 |    $72 |       6 |   50 GB |

The member count includes the owner. The storage limit counts original file bytes, including files retained during the trash retention period. Active households also keep any data that exceeds a new plan's limits after a downgrade. Additional uploads and invitations must fit the plan.

## Configure Stripe

1. Start in a Stripe sandbox. Create the four prices above, with each price recurring once per month or once per year. Set `STRIPE_PRICE_PERSONAL_MONTHLY`, `STRIPE_PRICE_PERSONAL_YEARLY`, `STRIPE_PRICE_FAMILY_MONTHLY`, and `STRIPE_PRICE_FAMILY_YEARLY` to their respective IDs.
2. Set `STRIPE_SECRET_KEY` to the server's key for that Stripe account and mode. Configure the Stripe Customer Portal to allow customers to update payment methods and cancel subscriptions. To offer plan changes in the portal, restrict its catalog to the four configured prices. [Configure the Stripe Customer Portal](https://docs.stripe.com/customer-management/configure-portal)
3. Register the HTTPS `/api/billing/webhook` endpoint for `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, and `invoice.payment_failed`. Set `STRIPE_WEBHOOK_SECRET` to that endpoint's signing secret. [Stripe subscription webhooks](https://docs.stripe.com/billing/subscriptions/webhooks)
4. Set `APP_URL` to the public HTTPS origin. Set `BILLING_ENABLED=true` and restart Life Vault.
5. In the owner's household settings, complete Checkout with a Stripe test payment method. Confirm the trial becomes active after the webhook, then use the portal to test cancellation. Test a failed renewal in the sandbox and confirm the owner can still download a ZIP. [Stripe subscription simulations](https://docs.stripe.com/billing/testing/test-clocks/simulate-subscriptions)

Each household receives one 14-day trial. Stripe receives the owner's email and household ID when Checkout creates a customer. Life Vault unlocks writes while the subscription is trialing or active and its term remains current. A failed renewal that moves the subscription to past due makes the household read-only. A payment that restores the subscription to active also restores writes.

Enabling billing on an existing instance makes households read-only until they have an active plan or trial. Owners can use the billing portal and export their vault while read-only. Confirm the plan settings and sandbox flows before switching the app to the separate live Stripe keys, prices, and webhook secret.

## Development

The integration suite uses the official Stripe SDK to sign test events. It exercises the actual webhook route against PostgreSQL with mocked Stripe API responses. CI runs browser tests with billing off, then switches to fixture Stripe settings to verify the hosted owner experience. The `stripe` dependency provides signature verification and the Checkout, subscription, and portal clients, and loads when a billing action or webhook runs in hosted mode.
