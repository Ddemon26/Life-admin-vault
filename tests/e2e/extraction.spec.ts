import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { register, signIn } from "./session";

test("OCRs a photo and a scanned PDF, then confirms corrected fields", async ({
  page,
  request,
}) => {
  test.setTimeout(65_000);
  const suffix = randomUUID().slice(0, 8);
  const user = {
    name: `OCR owner ${suffix}`,
    email: `ocr-${suffix}@example.test`,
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

  for (const extension of ["png", "pdf"]) {
    await page.goto(`${home}/documents/new`);
    await page.getByLabel("Document title").fill(`Warranty scan ${extension}`);
    const fixture = fileURLToPath(
      new URL(`../fixtures/scanned-warranty.${extension}`, import.meta.url),
    );
    await page.locator("input[name=files]").setInputFiles({
      name: `warranty.${extension}`,
      mimeType: extension === "pdf" ? "application/pdf" : "image/png",
      buffer: await readFile(fixture),
    });
    await page.getByRole("button", { name: "Upload documents" }).click();
    await page
      .getByRole("link", { name: "Review suggested fields" })
      .click({ timeout: 25_000 });
    await expect(page.getByText("OCR", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Expiry date")).toHaveValue("2032-03-14");
    await page.getByLabel("Expiry date").fill("2032-03-15");
    await page.getByRole("button", { name: "Confirm fields" }).click();
    await expect(page.getByText("Active", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Expiry date")).toHaveValue("2032-03-15");
  }
});
