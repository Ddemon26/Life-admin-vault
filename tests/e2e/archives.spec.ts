import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { samplePng } from "../fixtures/sample-image";
import { register, signIn } from "./session";

test("exports and restores a household ZIP through settings", async ({
  page,
  browser,
  request,
}) => {
  test.setTimeout(60_000);
  const suffix = randomUUID().slice(0, 8);
  const source = {
    name: `Source ${suffix}`,
    email: `source-${suffix}@example.test`,
  };
  const target = {
    name: `Target ${suffix}`,
    email: `target-${suffix}@example.test`,
  };
  await page.goto("/signup");
  await register(page, request, source);
  await signIn(page, source.email);
  const sourceLink = page.getByRole("link", {
    name: `${source.name}’s household`,
  });
  await expect(sourceLink).toBeVisible();
  const sourceHome = new URL(
    (await sourceLink.getAttribute("href"))!,
    page.url(),
  ).href;
  await page.goto(`${sourceHome}/documents/new`);
  await page.getByLabel("Document title").fill("Backup receipt");
  await page.locator("input[name=files]").setInputFiles({
    name: "receipt.png",
    mimeType: "image/png",
    buffer: samplePng,
  });
  await page.getByRole("button", { name: "Upload documents" }).click();
  await expect(
    page.getByRole("heading", { name: "Backup receipt" }),
  ).toBeVisible();
  await page.getByLabel("Category").selectOption("receipt");
  await page.getByLabel("Expiry date").fill("2033-04-01");
  await page.getByLabel("Notes").fill("Restore these notes.");
  await page.getByRole("button", { name: "Save document" }).click();
  await expect(page.getByText("Active", { exact: true })).toBeVisible();

  await page.goto(`${sourceHome}/settings`);
  await expect(
    page.getByRole("heading", { name: "Billing", exact: true }),
  ).toHaveCount(0);
  expect((await request.post("/api/billing/webhook")).status()).toBe(404);
  const path = await page
    .getByRole("link", { name: "Download vault ZIP" })
    .getAttribute("href");
  const download = await page.request.get(path!);
  expect(download.ok()).toBe(true);
  expect(download.headers()["content-disposition"]).toContain("attachment");
  const zip = await download.body();

  const destination = await browser.newPage();
  try {
    await destination.goto(new URL("/signup", sourceHome).href);
    await register(destination, request, target);
    await signIn(destination, target.email);
    const targetLink = destination.getByRole("link", {
      name: `${target.name}’s household`,
    });
    await expect(targetLink).toBeVisible();
    const targetHome = new URL(
      (await targetLink.getAttribute("href"))!,
      destination.url(),
    ).href;
    await destination.goto(`${targetHome}/settings`);
    await destination.getByLabel("Life Vault ZIP").setInputFiles({
      name: "life-vault.zip",
      mimeType: "application/zip",
      buffer: zip,
    });
    await destination.getByRole("button", { name: "Import vault ZIP" }).click();
    await expect(destination.getByRole("status")).toHaveText(
      "Imported 1 document.",
    );
    await destination.goto(`${targetHome}/documents`);
    await destination.getByRole("link", { name: "Backup receipt" }).click();
    await expect(destination.getByLabel("Notes")).toHaveValue(
      "Restore these notes.",
    );
    await expect(destination.getByLabel("Expiry date")).toHaveValue(
      "2033-04-01",
    );
    const original = await destination
      .getByRole("link", { name: "Download file 1" })
      .getAttribute("href");
    expect(
      await (
        await destination.request.get(new URL(original!, targetHome).href)
      ).body(),
    ).toEqual(samplePng);
  } finally {
    await destination.close();
  }
});
