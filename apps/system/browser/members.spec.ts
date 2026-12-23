/** An owner invites someone by email; the invitation arrives (Mailpit) and its link lets them join. */
import { expect, test } from "@playwright/test";

import { urls } from "../src/config.ts";
import { newTenant, PASSWORD, uniqueToken } from "../src/lib/api-client.ts";
import { linkIn, waitForEmail } from "../src/lib/mailpit.ts";
import { signInAs, submitPolitely } from "./helpers.ts";

test("an invited person signs up from the email and joins the organization", async ({ page, browser }) => {
  const owner = await newTenant("owner");
  const invitee = `${uniqueToken("invitee")}@example.com`;

  await signInAs(page, owner);
  await page.goto("/members");
  await page.getByRole("button", { name: "Invite people" }).click();
  const dialog = page.getByRole("dialog", { name: "Invite people" });
  await dialog.getByLabel("Email").fill(invitee);
  await dialog.getByRole("button", { name: "Send invitation" }).click();
  const created = page.getByRole("dialog", { name: "Invitation created" });
  const shown = await created.getByRole("textbox", { name: "Link" }).inputValue();
  await created.getByRole("button", { name: "Done" }).click();
  await page.getByRole("tab", { name: /Invitations/ }).click();
  await expect(page.getByRole("table", { name: "Invitations" }).getByText(invitee)).toBeVisible();

  const email = await waitForEmail(invitee);
  const link = linkIn(email, `${urls.app}/accept-invitation/`);
  // The dialog hands out the same link as the email, for servers without SMTP.
  expect(shown).toBe(link);

  // The invitee, in their own browser.
  const context = await browser.newContext();
  const theirs = await context.newPage();
  await theirs.goto(link);
  await expect(theirs.getByText("You have been invited")).toBeVisible();
  await theirs.getByRole("link", { name: "Create an account" }).click();
  await theirs.getByLabel("Name").fill("Ivy Invitee");
  await theirs.getByLabel("Email").fill(invitee);
  await theirs.getByLabel("Password", { exact: true }).fill(PASSWORD);
  const accept = theirs.getByRole("button", { name: "Accept invitation" });
  await submitPolitely(theirs, theirs.getByRole("button", { name: "Create account" }), async () => {
    await expect(accept).toBeVisible({ timeout: 5000 });
  });
  await accept.click();
  await expect(theirs).toHaveURL(/\/home/);
  await context.close();

  await page.goto("/members");
  await expect(page.getByRole("row", { name: /Ivy Invitee/ })).toBeVisible();
  await page.getByRole("tab", { name: /Invitations/ }).click();
  await expect(page.getByText("No open invitations")).toBeVisible();
});
