/** The developer pages: create an API key a server can use, and register a webhook endpoint. */
import { expect, test } from "@playwright/test";

import { WEBHOOK_TARGET } from "../src/config.ts";
import { ApiClient, newTenant } from "../src/lib/api-client.ts";
import { signInAs } from "./helpers.ts";

test("an owner creates an API key that works against the API", async ({ page }) => {
  const tenant = await newTenant("keys-ui");
  await signInAs(page, tenant);
  await page.goto("/developers/api-keys");

  await page
    .getByRole("button", { name: /Create/ })
    .first()
    .click();
  const dialog = page.getByRole("dialog", { name: "Create an API key" });
  await dialog.getByLabel("Name").fill("Render farm");
  await dialog.getByRole("button", { name: "Create key" }).click();

  const secret = await page.getByLabel("API key", { exact: true }).inputValue();
  expect(secret).toMatch(/^vcx_live_/);
  await page.getByRole("button", { name: "I have saved it" }).click();
  await expect(page.getByRole("row", { name: /Render farm/ })).toBeVisible();

  expect((await new ApiClient(secret).request("GET", "/api/v1/videos")).status).toBe(200);
});

test("an owner adds a webhook endpoint and sends it a test event", async ({ page }) => {
  const tenant = await newTenant("hooks-ui");
  await signInAs(page, tenant);
  await page.goto("/developers/webhooks");

  await page.getByRole("button", { name: "Add endpoint" }).click();
  const dialog = page.getByRole("dialog", { name: "Add a webhook" });
  await dialog.getByLabel("Endpoint URL").fill(WEBHOOK_TARGET);
  await dialog.getByLabel("Description (optional)").fill("Receiver");
  await dialog.getByRole("button", { name: /Add|Save/ }).click();

  await page.getByRole("button", { name: "I have saved it" }).click();
  await expect(page.getByTitle(WEBHOOK_TARGET)).toBeVisible();

  const deliveries = page.getByRole("region", { name: "Deliveries" });
  await deliveries.getByRole("button", { name: "Send test event" }).click();
  await expect(async () => {
    await deliveries.getByRole("button", { name: "Refresh" }).click();
    await expect(deliveries.getByRole("cell", { name: /Delivered/ }).first()).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 60_000 });
});
