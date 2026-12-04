import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { register, signIn } from "./session";

test("shows hosted plans and preserves exports in a read-only household", async ({
  page,
  request,
}) => {
  test.skip(
    process.env.TEST_BILLING_ENABLED !== "true",
    "Requires a hosted-mode test instance",
  );
  const suffix = randomUUID().slice(0, 8);
  const account = {
    name: `Hosted ${suffix}`,
    email: `hosted-${suffix}@example.test`,
  };
  await page.goto("/signup");
  await register(page, request, account);
  await signIn(page, account.email);
  const household = page.getByRole("link", {
    name: `${account.name}’s household`,
  });
  const url = await household.getAttribute("href");
  await page.goto(`${url}/settings`);

  await expect(
    page.getByRole("heading", { name: "Billing", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Personal", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Family", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("1 member · 10 GB")).toBeVisible();
  await expect(page.getByText("6 members · 50 GB")).toBeVisible();
  await expect(
    page.getByText(/first subscription includes a 14-day trial/),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Continue to Stripe" }),
  ).toHaveCount(2);
  await expect(page.getByText(/This household is read-only/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Import vault ZIP" }),
  ).toHaveCount(0);

  const exportUrl = await page
    .getByRole("link", { name: "Download vault ZIP" })
    .getAttribute("href");
  expect((await page.request.get(exportUrl!)).ok()).toBe(true);
  await page.goto(`${url}/documents/new`);
  await expect(
    page.getByRole("button", { name: "Upload documents" }),
  ).toHaveCount(0);
  const invalidEvent = await request.post("/api/billing/webhook", {
    headers: { "stripe-signature": "t=1,v1=invalid" },
    data: {},
  });
  expect(invalidEvent.status()).toBe(400);
});
