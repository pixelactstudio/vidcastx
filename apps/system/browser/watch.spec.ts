/**
 * The public side: the watch page plays a video in `<vidcastx-player>`, counts the view and seeks by
 * chapter through the player's API, and the embed plays inside a page served from another origin.
 * The fake AI provides the chapters (src/fakes/ai-script.ts).
 */
import { createServer } from "node:http";
import type { Server } from "node:http";
import { expect, test } from "@playwright/test";

import { urls } from "../src/config.ts";
import { newTenant } from "../src/lib/api-client.ts";
import { currentTime, expectPlaying, play, playerVideo, waitForAi } from "./helpers.ts";

let playbackId = "";
let title = "";
let hostPage: Server;
let hostPageUrl = "";

test.beforeAll(async () => {
  const tenant = await newTenant("watch");
  title = `Penguin watch ${tenant.orgId.slice(-6)}`;
  const video = await tenant.api.uploadReadyVideo({ title, visibility: "public" });
  playbackId = video.playbackId;
  await waitForAi(tenant, video.id);

  // Someone else's site: a different origin (127.0.0.1 and its own port) that embeds the player.
  hostPage = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "text/html" });
    response.end(`<!doctype html><title>Partner blog</title><h1>Partner blog</h1>
      <iframe title="Vidcastx player" src="${urls.app}/embed/${playbackId}" width="640" height="360"></iframe>`);
  });
  await new Promise<void>((resolve) => hostPage.listen(0, "127.0.0.1", resolve));
  const address = hostPage.address();
  if (address === null || typeof address === "string") throw new Error("the host page is not on TCP");
  hostPageUrl = `http://127.0.0.1:${String(address.port)}/`;
});

test.afterAll(async () => {
  await new Promise((resolve) => hostPage.close(resolve));
});

test("the watch page plays the video and seeks to a chapter", async ({ page }) => {
  await page.goto(`/v/${playbackId}`);
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.locator("vidcastx-player")).toHaveAttribute("playback-id", playbackId);
  const video = playerVideo(page);
  const viewReport = page.waitForResponse(
    (response) => response.url().endsWith(`/playback/${playbackId}/views`) && response.request().method() === "POST",
  );

  await play(video);
  await expectPlaying(video);
  // The player counts the view itself when playback starts.
  expect((await viewReport).ok()).toBe(true);

  // The transcript is the panel's first tab.
  await page.getByRole("tab", { name: "Chapters" }).click();
  const chapters = page.getByRole("region", { name: "Chapters" });
  await chapters.getByRole("button", { name: /Goodbye/ }).click();
  await expect.poll(() => currentTime(video)).toBeGreaterThanOrEqual(6);
  await chapters.getByRole("button", { name: /Orange penguins/ }).click();
  await expect.poll(() => currentTime(video)).toBeGreaterThanOrEqual(3);
  expect(await currentTime(video)).toBeLessThan(6);
});

test("a link with ?t= starts the video part way in", async ({ page }) => {
  await page.goto(`/v/${playbackId}?t=5`);
  const video = playerVideo(page);
  await expect.poll(() => currentTime(video)).toBeGreaterThanOrEqual(5);
});

test("the embed plays inside a page on another origin", async ({ page }) => {
  await page.goto(hostPageUrl);
  await expect(page.getByRole("heading", { name: "Partner blog" })).toBeVisible();
  const video = playerVideo(page.frameLocator("iframe[title='Vidcastx player']"));

  await play(video);
  await expectPlaying(video);
});

test("the share dialog offers the iframe and the web component", async ({ page }) => {
  await page.goto(`/v/${playbackId}`);
  const dialog = page.getByRole("dialog");
  // The server renders the button before the page can act on it.
  await expect(async () => {
    await page.getByRole("button", { name: "Share", exact: true }).click();
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass();
  const code = dialog.locator("pre");
  await expect(code).toContainText(`<iframe src="${urls.app}/embed/${playbackId}"`);

  await dialog.getByRole("radio", { name: "Web component" }).click();

  await expect(code).toContainText("/@vidcastx/player@");
  await expect(code).toContainText(`playback-id="${playbackId}"`);
  await expect(code).toContainText(`api-url="${urls.api}"`);
});
