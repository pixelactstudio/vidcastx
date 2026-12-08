/**
 * The public side: the watch page plays a video and seeks by chapter, and the embed plays inside a
 * page served from another origin. The fake AI provides the chapters (src/fakes/ai-script.ts).
 */
import { createServer } from "node:http";
import type { Server } from "node:http";
import { expect, test } from "@playwright/test";

import { urls } from "../src/config.ts";
import { newTenant } from "../src/lib/api-client.ts";
import { currentTime, expectPlaying, play, waitForAi } from "./helpers.ts";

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
      <iframe title="VidcastX player" src="${urls.app}/embed/${playbackId}" width="640" height="360"></iframe>`);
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
  const video = page.locator("video");

  await play(video);
  await expectPlaying(video);

  const chapters = page.getByRole("region", { name: "Chapters" });
  await chapters.getByRole("button", { name: /Goodbye/ }).click();
  await expect.poll(() => currentTime(video)).toBeGreaterThanOrEqual(6);
  await chapters.getByRole("button", { name: /Orange penguins/ }).click();
  await expect.poll(() => currentTime(video)).toBeGreaterThanOrEqual(3);
  expect(await currentTime(video)).toBeLessThan(6);
});

test("a link with ?t= starts the video part way in", async ({ page }) => {
  await page.goto(`/v/${playbackId}?t=5`);
  const video = page.locator("video");
  await expect.poll(() => currentTime(video)).toBeGreaterThanOrEqual(5);
});

test("the embed plays inside a page on another origin", async ({ page }) => {
  await page.goto(hostPageUrl);
  await expect(page.getByRole("heading", { name: "Partner blog" })).toBeVisible();
  const video = page.frameLocator("iframe[title='VidcastX player']").locator("video");

  await play(video);
  await expectPlaying(video);
});
