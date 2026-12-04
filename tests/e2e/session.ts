import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { mailLink } from "./mailpit";

export const initialPassword = "A long first password for tests";

export async function register(
  page: Page,
  request: APIRequestContext,
  user: { name: string; email: string },
) {
  await page.getByLabel("Your name").fill(user.name);
  await page.getByLabel("Email address").fill(user.email);
  await page.getByLabel("Password").fill(initialPassword);
  await page.getByRole("button", { name: "Create an account" }).click();
  await expect(page.getByRole("status")).toContainText("Check your inbox");
  await page.goto(
    await mailLink(request, user.email, "Verify your Life Vault email"),
  );
  await expect(page.getByRole("status")).toContainText(
    "email address is verified",
  );
}

export async function signIn(
  page: Page,
  email: string,
  password = initialPassword,
) {
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}
