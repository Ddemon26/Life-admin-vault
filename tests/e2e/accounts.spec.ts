import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { mailLink } from "./mailpit";
import { register, signIn } from "./session";

test("creates a household, accepts a viewer invitation, and keeps other households private", async ({
  page,
  browser,
  request,
}) => {
  const suffix = randomUUID().slice(0, 8);
  const owner = {
    name: `Owner ${suffix}`,
    email: `owner-${suffix}@example.test`,
  };
  const viewer = {
    name: `Viewer ${suffix}`,
    email: `viewer-${suffix}@example.test`,
  };

  await page.goto("/signup");
  await register(page, request, owner);
  await signIn(page, owner.email);
  await page.getByRole("link", { name: `${owner.name}’s household` }).click();
  await expect(page).toHaveURL(/\/households\/[a-f0-9-]+$/);
  const ownerHousehold = page.url();
  await page.getByLabel("Display name").fill("First profile");
  await page.getByRole("button", { name: "Add person" }).click();
  await expect(
    page.getByRole("heading", { name: "First profile" }),
  ).toBeVisible();
  const firstProfile = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: "First profile" }) });
  await firstProfile.getByLabel("Display name").fill("Updated profile");
  await firstProfile.getByRole("button", { name: "Save profile" }).click();
  await expect(
    page.getByRole("heading", { name: "Updated profile" }),
  ).toBeVisible();

  await page
    .getByRole("region", { name: "Invite a member" })
    .getByLabel("Email address")
    .fill(viewer.email);
  await page.getByRole("button", { name: "Invite a member" }).click();
  await expect(page.getByText("Invitation sent.")).toBeVisible();
  const invite = await mailLink(
    request,
    viewer.email,
    "You’re invited to a Life Vault household",
  );

  const viewerPage = await browser.newPage();
  try {
    await viewerPage.goto(invite);
    await viewerPage.getByRole("link", { name: "Create an account" }).click();
    await register(viewerPage, request, viewer);
    await signIn(viewerPage, viewer.email);
    await viewerPage.getByRole("button", { name: "Accept invitation" }).click();
    await expect(viewerPage).toHaveURL(ownerHousehold);
    await expect(
      viewerPage.getByRole("heading", { name: "Updated profile" }),
    ).toBeVisible();
    await expect(
      viewerPage.getByRole("button", { name: "Add person" }),
    ).toHaveCount(0);
    await expect(
      viewerPage.getByRole("button", { name: "Save profile" }),
    ).toHaveCount(0);

    await viewerPage
      .getByRole("link", { name: "Households", exact: true })
      .click();
    const other = await viewerPage
      .getByRole("link", { name: `${viewer.name}’s household` })
      .getAttribute("href");
    expect(other).toBeTruthy();
    await page.goto(new URL(other!, ownerHousehold).href);
    await expect(
      page.getByRole("heading", { name: "Page not found" }),
    ).toBeVisible();

    await page.goto(ownerHousehold);
    const membership = page
      .getByRole("listitem")
      .filter({ hasText: viewer.name });
    await membership.getByLabel("Role").selectOption("adult");
    await membership.getByRole("button", { name: "Save role" }).click();
    await expect(membership.getByRole("status")).toHaveText("Saved.");
    await viewerPage.goto(ownerHousehold);
    await expect(
      viewerPage.getByRole("button", { name: "Add person" }),
    ).toBeVisible();

    await membership.getByRole("button", { name: "Remove member" }).click();
    await expect(membership).toHaveCount(0);
    await viewerPage.reload();
    await expect(
      viewerPage.getByRole("heading", { name: "Page not found" }),
    ).toBeVisible();
  } finally {
    await viewerPage.close();
  }
});

test("signs in by magic link and resets a forgotten password", async ({
  page,
  request,
}) => {
  const suffix = randomUUID().slice(0, 8);
  const user = {
    name: `Link test ${suffix}`,
    email: `link-${suffix}@example.test`,
  };
  await page.goto("/signup");
  await register(page, request, user);
  await page.getByRole("link", { name: "Email me a sign-in link" }).click();
  await expect(
    page.getByRole("heading", { name: "Email me a sign-in link" }),
  ).toBeVisible();
  await page.getByLabel("Email address").fill(user.email);
  await page.getByRole("button", { name: "Send link" }).click();
  await page.goto(await mailLink(request, user.email, "Sign in to Life Vault"));
  await expect(
    page.getByRole("heading", { name: "Your households" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(
    page.getByRole("heading", { name: "Reset your password" }),
  ).toBeVisible();
  await page.getByLabel("Email address").fill(user.email);
  await page.getByRole("button", { name: "Send link" }).click();
  await page.goto(
    await mailLink(request, user.email, "Reset your Life Vault password"),
  );
  const newPassword = "A different long password for tests";
  await page.getByLabel("New password").fill(newPassword);
  await page.getByRole("button", { name: "Reset your password" }).click();
  await expect(page.getByRole("status")).toContainText("password was reset");
  await signIn(page, user.email, newPassword);
  await expect(
    page.getByRole("heading", { name: "Your households" }),
  ).toBeVisible();
});
