import { expect, test } from "@playwright/test";

test("reports readiness and shows the instance status at both viewport widths", async ({
  page,
  request,
}) => {
  const health = await request.get("/api/health");
  expect(health.ok()).toBe(true);
  expect(await health.json()).toEqual({
    ok: true,
    checks: { database: "ok", storage: "ok" },
  });

  const response = await page.goto("/status");
  expect(response?.headers()["content-security-policy"]).toContain(
    "frame-ancestors 'none'",
  );
  expect(response?.headers()["strict-transport-security"]).toContain(
    "max-age=31536000",
  );
  await expect(
    page.getByRole("heading", { name: "Instance status" }),
  ).toBeVisible();
  await expect(page.getByText("Available", { exact: true })).toHaveCount(2);

  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(await page.evaluate(() => window.innerWidth));

  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("button", { name: "Refresh status" }),
  ).toBeFocused();
  await Promise.all([
    page.waitForEvent("domcontentloaded"),
    page.keyboard.press("Enter"),
  ]);
  await expect(page.getByText("Available", { exact: true })).toHaveCount(2);
});
