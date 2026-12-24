/**
 * In the studio, a private video plays in `<vidcastx-player>` with a playback token, and its
 * transcript and chapters seek the player through the player's API.
 */
import { expect, test } from "@playwright/test";

import type { Tenant } from "../src/lib/api-client.ts";
import { newTenant } from "../src/lib/api-client.ts";
import { currentTime, expectPlaying, play, playerVideo, signInAs, waitForAi } from "./helpers.ts";

let tenant: Tenant;
let videoId = "";

test.beforeAll(async () => {
  tenant = await newTenant("studio");
  // Private, so the page plays it with a playback token (a `signed` video).
  videoId = (await tenant.api.uploadReadyVideo({ title: "Studio seeking", visibility: "private" })).id;
  await waitForAi(tenant, videoId);
});

test("clicking a transcript line or a chapter seeks the player there", async ({ page }) => {
  await signInAs(page, tenant);
  await page.goto(`/videos/${videoId}`);
  await expect(page.getByRole("heading", { name: "Studio seeking" })).toBeVisible();
  await expect(page.locator("vidcastx-player")).toHaveAttribute("token", /.+/);
  const video = playerVideo(page);

  await play(video);
  await expectPlaying(video);

  await page.getByRole("tab", { name: "Transcript" }).click();
  await page.getByRole("button", { name: /orange penguins on the ice/ }).click();
  await expect.poll(() => currentTime(video)).toBeGreaterThanOrEqual(3);
  expect(await currentTime(video)).toBeLessThan(6);

  await page.getByRole("tab", { name: "Chapters" }).click();
  await page.getByRole("button", { name: /Goodbye/ }).click();
  await expect.poll(() => currentTime(video)).toBeGreaterThanOrEqual(6);
});
