/** A visitor signs up, creates an organization, signs out and back in. */
import { expect, test } from "@playwright/test";

import { PASSWORD, uniqueToken } from "../src/lib/api-client.ts";
import { submitPolitely } from "./helpers.ts";

test("a visitor signs up, creates an organization, then signs out and back in", async ({ page }) => {
  const email = `${uniqueToken("browser")}@example.com`;
  const organization = `Studio ${uniqueToken("")}`;

  await page.goto("/sign-up");
  await page.getByLabel("Name").fill("Grace Browser");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  // A new account has no organization yet, so the app asks for one first.
  await submitPolitely(page, page.getByRole("button", { name: "Create account" }), async () => {
    await expect(page).toHaveURL(/\/create-organization/, { timeout: 5000 });
  });
  await page.getByLabel("Organization name").fill(organization);
  await page.getByRole("button", { name: "Create organization" }).click();
  await expect(page).toHaveURL(/\/home/);
  await expect(page.getByText(organization).first()).toBeVisible();

  await page.context().clearCookies();
  await page.goto("/library");
  await expect(page).toHaveURL(/\/sign-in/);

  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  // Signing in returns to the page the visitor was sent away from.
  await submitPolitely(page, page.getByRole("button", { name: "Sign in" }), async () => {
    await expect(page).toHaveURL(/\/library/, { timeout: 5000 });
  });
  await expect(page.getByText(organization).first()).toBeVisible();
});

test("a wrong password keeps the visitor out", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(`${uniqueToken("nobody")}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill("wrong-password-123");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText(/invalid email or password/i)).toBeVisible();
  await expect(page).toHaveURL(/\/sign-in/);
});
