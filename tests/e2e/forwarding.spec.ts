import { createHmac, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { samplePdf } from "../fixtures/sample-pdf";
import { register, signIn } from "./session";

test("shows the forward address only when enabled and imports a signed attachment", async ({
  page,
  request,
}) => {
  const suffix = randomUUID().slice(0, 8);
  const user = {
    name: `Forwarding owner ${suffix}`,
    email: `forwarding-${suffix}@example.test`,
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
  await page.goto(`${home}/settings`);
  const secret = process.env.TEST_INBOUND_SECRET;
  if (!secret) {
    await expect(
      page.getByRole("heading", { name: "Forward to Life Vault" }),
    ).toHaveCount(0);
    expect((await request.post("/api/inbound")).status()).toBe(404);
    return;
  }

  const forwarding = page.getByLabel("Forwarding address");
  const original = await forwarding.inputValue();
  await page
    .getByRole("button", { name: "Replace forwarding address" })
    .click();
  await expect(forwarding).not.toHaveValue(original);
  const address = await forwarding.inputValue();
  const attachment = samplePdf([
    "Synthetic received notice",
    "Valid until April 22, 2033",
  ]);
  async function deliver(to: string) {
    const body = JSON.stringify({
      messageId: randomUUID(),
      to,
      from: user.email,
      subject: "Forwarded policy",
      attachments: [{ content: attachment.toString("base64") }],
    });
    const timestamp = String(Math.floor(Date.now() / 1_000));
    const signature = createHmac("sha256", secret!)
      .update(`${timestamp}.${body}`)
      .digest("hex");
    return request.post("/api/inbound", {
      data: body,
      headers: {
        "Content-Type": "application/json",
        "X-Life-Vault-Timestamp": timestamp,
        "X-Life-Vault-Signature": `sha256=${signature}`,
      },
    });
  }

  expect((await deliver(original)).status()).toBe(403);
  expect((await deliver(address)).status()).toBe(202);
  await page.goto(`${home}/documents`);
  await page.getByRole("link", { name: "Forwarded policy" }).click();
  await page
    .getByRole("link", { name: "Review suggested fields" })
    .click({ timeout: 20_000 });
  await expect(page.getByLabel("Expiry date")).toHaveValue("2033-04-22");
});
