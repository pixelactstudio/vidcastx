/** In the studio, a video's chapters and transcript seek its player. */
import { expect, test } from "@playwright/test";

import type { Tenant } from "../src/lib/api-client.ts";
import { newTenant } from "../src/lib/api-client.ts";
import { currentTime, signInAs, waitForAi } from "./helpers.ts";

let tenant: Tenant;
let videoId = "";

test.beforeAll(async () => {
  tenant = await newTenant("studio");
  videoId = (await tenant.api.uploadReadyVideo({ title: "Studio seeking" })).id;
  await waitForAi(tenant, videoId);
});

test("clicking a transcript line or a chapter seeks the player there", async ({ page }) => {
  await signInAs(page, tenant);
  await page.goto(`/videos/${videoId}`);
  await expect(page.getByRole("heading", { name: "Studio seeking" })).toBeVisible();
  const video = page.locator("video");

  await page.getByRole("tab", { name: "Transcript" }).click();
  await page.getByRole("button", { name: /orange penguins on the ice/ }).click();
  await expect.poll(() => currentTime(video)).toBeGreaterThanOrEqual(3);
  expect(await currentTime(video)).toBeLessThan(6);

  await page.getByRole("tab", { name: "Chapters" }).click();
  await page.getByRole("button", { name: /Goodbye/ }).click();
  await expect.poll(() => currentTime(video)).toBeGreaterThanOrEqual(6);
});
