import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { samplePng } from "../fixtures/sample-image";
import { register, signIn } from "./session";

test("updates an expiry from a renewal link and revokes the household calendar", async ({
  page,
  request,
}) => {
  const suffix = randomUUID().slice(0, 8);
  const user = {
    name: `Calendar owner ${suffix}`,
    email: `calendar-${suffix}@example.test`,
  };
  await page.goto("/signup");
  await register(page, request, user);
  await signIn(page, user.email);
  const household = page.getByRole("link", {
    name: `${user.name}’s household`,
  });
  await expect(household).toBeVisible();
  const home = new URL((await household.getAttribute("href"))!, page.url())
    .href;
  await page.goto(`${home}/documents/new`);
  await page.getByLabel("Document title").fill("Family permit");
  await page.locator("input[name=files]").setInputFiles({
    name: "permit.png",
    mimeType: "image/png",
    buffer: samplePng,
  });
  await page.getByRole("button", { name: "Upload documents" }).click();
  await expect(
    page.getByRole("heading", { name: "Family permit" }),
  ).toBeVisible();
  const document = new URL(page.url());
  await page.getByLabel("Expiry date").fill("2033-03-01");
  await page.getByRole("button", { name: "Save document" }).click();
  await expect(page.getByText("Active", { exact: true })).toBeVisible();

  const renewal = new URL("/login", home);
  renewal.searchParams.set("returnTo", `${document.pathname}?renew=expiryDate`);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await page.goto(renewal.href);
  await signIn(page, user.email);
  await expect(
    page.getByRole("heading", { name: "Enter the new date" }),
  ).toBeVisible();
  await page.getByLabel("Expiry date").fill("2033-04-01");
  await page.getByRole("button", { name: "Save new date" }).click();
  await expect(
    page.getByRole("heading", { name: "Document details" }),
  ).toBeVisible();
  await expect(page.getByLabel("Expiry date")).toHaveValue("2033-04-01");

  await page.goto(`${home}/settings`);
  await page.getByLabel("Local delivery hour").selectOption("8");
  await page.getByLabel("Time zone").fill("America/Vancouver");
  await page.getByRole("button", { name: "Save email preferences" }).click();
  await expect(
    page.getByRole("region", { name: "Email reminders" }).getByRole("status"),
  ).toHaveText("Saved.");
  await page.getByRole("button", { name: "Create calendar link" }).click();
  const url = await page.getByLabel("Private calendar URL").inputValue();
  const calendar = await request.get(url);
  expect(calendar.ok()).toBe(true);
  expect(calendar.headers()["content-type"]).toContain("text/calendar");
  expect(await calendar.text()).toContain("DTSTART;VALUE=DATE:20330401");
  await page.getByRole("button", { name: "Revoke calendar link" }).click();
  await expect(page.getByLabel("Private calendar URL")).toHaveCount(0);
  expect((await request.get(url)).status()).toBe(404);
});
