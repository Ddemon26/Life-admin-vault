import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { samplePng } from "../fixtures/sample-image";
import { samplePdf } from "../fixtures/sample-pdf";
import { register, signIn } from "./session";

test("uploads multiple files, finds a word inside the PDF, edits fields and deletes the document", async ({
  page,
  request,
}) => {
  const suffix = randomUUID().slice(0, 8);
  const user = {
    name: `Document owner ${suffix}`,
    email: `documents-${suffix}@example.test`,
  };
  await page.goto("/signup");
  await register(page, request, user);
  await signIn(page, user.email);
  await page.getByRole("link", { name: `${user.name}’s household` }).click();
  await page.getByRole("link", { name: "Upload documents" }).click();
  await page.getByLabel("Document title").fill("Test insurance document");
  const pdf = samplePdf([
    "Sample policy",
    "Word for search: Amethyst",
    "Expires on December 3, 2030",
  ]);
  await page.locator("input[name=files]").setInputFiles({
    name: "one.pdf",
    mimeType: "application/pdf",
    buffer: pdf,
  });
  await page.locator("input[name=camera]").setInputFiles({
    name: "page.png",
    mimeType: "image/png",
    buffer: samplePng,
  });
  await page.getByRole("button", { name: "Upload documents" }).click();
  await expect(
    page.getByRole("heading", { name: "Test insurance document" }),
  ).toBeVisible();
  await expect(page.getByText("Needs review", { exact: true })).toBeVisible({
    timeout: 20_000,
  });
  await expect(
    page.getByRole("link", { name: "Download file 2" }),
  ).toBeVisible();
  const attachment = await page
    .getByRole("link", { name: "Download file 1" })
    .getAttribute("href");
  expect(attachment).toBeTruthy();
  const original = await page.request.get(attachment!);
  expect(original.headers()["content-disposition"]).toContain("attachment");
  expect(original.headers()["cache-control"]).toBe("private, no-store");
  expect(await original.body()).toEqual(pdf);
  expect((await request.get(attachment!)).status()).toBe(404);
  const preview = await page.request.get(`${attachment}?preview=1`);
  expect(preview.ok()).toBe(true);
  expect(preview.headers()["content-type"]).toBe("image/png");

  await page.getByRole("link", { name: "Browse documents" }).click();
  await page
    .getByRole("searchbox", { name: "Search documents" })
    .fill("amethyst");
  await page.getByRole("button", { name: "Search and filter" }).click();
  await expect(page).toHaveURL(/search=amethyst/);
  await page.getByRole("link", { name: "Test insurance document" }).click();
  await page.getByLabel("Document title").fill("Renewed insurance");
  await page.getByLabel("Category").selectOption("insurance");
  await page.getByRole("button", { name: "Save document" }).click();
  await expect(
    page.getByRole("heading", { name: "Renewed insurance" }),
  ).toBeVisible();
  await page.locator("summary").filter({ hasText: "Delete document" }).click();
  await page.getByRole("button", { name: "Delete document" }).click();
  await expect(
    page.getByText("No documents match these filters."),
  ).toBeVisible();
  expect((await page.request.get(attachment!)).status()).toBe(404);
});

test("serves an installable app manifest and registers its service worker", async ({
  page,
  request,
}) => {
  await page.goto("/login");
  const response = await request.get("/manifest.webmanifest");
  expect(response.ok()).toBe(true);
  const manifest = await response.json();
  expect(manifest.display).toBe("standalone");
  for (const icon of manifest.icons) {
    const image = await request.get(icon.src);
    expect(image.ok()).toBe(true);
    expect(image.headers()["content-type"]).toBe("image/png");
  }
  await expect
    .poll(() =>
      page.evaluate(async () =>
        Boolean(await navigator.serviceWorker.getRegistration()),
      ),
    )
    .toBe(true);
});
