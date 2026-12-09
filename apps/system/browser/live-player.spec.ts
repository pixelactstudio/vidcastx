/**
 * The player's live mode (L5): `<vidcastx-player>` from `@vidcastx/player`, built as its one-file CDN
 * bundle, on a page served from the app's origin (the API trusts it). FFmpeg pushes a generated
 * (`lavfi`) stream to MediaMTX; the live worker and the API (L2–L4) turn it into HLS. The player
 * waits for the stream and starts by itself, plays it live, shows the ended screen when the
 * encoder stops, reconnects after a drop, and shows the disabled screen. With a DVR window (L8) the
 * viewer seeks back on the player's DVR bar and returns to live with the live button. The watch page
 * and the embed render the same player, so the last test drives them for a live stream.
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import { z } from "zod";

import type { Tenant } from "../src/lib/api-client.ts";
import { REPO_ROOT, urls } from "../src/config.ts";
import { newTenant } from "../src/lib/api-client.ts";
import { parseJson } from "../src/lib/http.ts";
import { LivePublisher } from "../src/lib/live-publisher.ts";
import { run } from "../src/lib/process.ts";
import { expectPlaying, play, playerVideo } from "./helpers.ts";

/** From the encoder connecting to the stream playing: MediaMTX, the live worker's first segments, the API. */
const GO_LIVE_TIMEOUT_MS = 90_000;
/** A status change reaches the player within one poll (10 s while live) plus the API's own detection. */
const STATE_TIMEOUT_MS = 60_000;

const HARNESS = `${urls.app}/__live-player-test`;

const StreamSchema = z.object({
  id: z.string(),
  playbackId: z.string(),
  publish: z.object({ rtmpPublishUrl: z.string() }),
});
type Stream = z.infer<typeof StreamSchema>;

let tenant: Tenant;
let bundleDirectory = "";

// One bundle per worker process: workers build in parallel, each into its own folder.
test.beforeAll(async () => {
  bundleDirectory = await mkdtemp(path.join(tmpdir(), "vidcastx-player-"));
  await run(
    "pnpm",
    ["--filter", "@vidcastx/player", "exec", "vite", "build", "--mode", "cdn", "--outDir", bundleDirectory],
    { cwd: REPO_ROOT, capture: true },
  );
  tenant = await newTenant("live-player");
});

test.afterAll(async () => {
  if (bundleDirectory) await rm(bundleDirectory, { recursive: true, force: true });
});

async function createStream(name: string, reconnectWindowSeconds: number, dvrWindowSeconds = 0): Promise<Stream> {
  return parseJson(
    await tenant.api.request("POST", "/api/v1/live-streams", {
      name,
      reconnectWindowSeconds,
      dvrWindowSeconds,
      visibility: "public",
      mode: "passthrough",
    }),
    StreamSchema,
    "create a live stream",
  );
}

/**
 * Opens a page with one muted `<vidcastx-player>` (muted, so the browser lets it start by itself
 * when the stream goes live) and returns the element.
 */
async function openPlayer(page: Page, playbackId: string): Promise<Locator> {
  await page.route(`${HARNESS}/vidcastx-player.js`, async (route) => {
    await route.fulfill({ path: path.join(bundleDirectory, "vidcastx-player.js"), contentType: "text/javascript" });
  });
  await page.route(`${HARNESS}/`, async (route) => {
    await route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html lang="en"><meta charset="utf-8"><title>Live player</title>
        <body style="max-width: 48rem; margin: 2rem auto">
        <vidcastx-player playback-id="${playbackId}" api-url="${urls.api}" muted></vidcastx-player>
        <script src="vidcastx-player.js"></script>`,
    });
  });
  await page.goto(`${HARNESS}/`);
  return page.locator("vidcastx-player");
}

/** The player's live screen: waiting, reconnecting, ended or disabled (Video.js has status regions of its own). */
function screenOf(player: Locator): Locator {
  return player.locator(".vidcastx-live-screen");
}

/** Whether the player's playhead moves (and it is not paused) over a second and a half. */
async function isAdvancing(player: Locator): Promise<boolean> {
  return player.evaluate(async (element) => {
    const read = (name: string): unknown => Reflect.get(element, name);
    const before = read("currentTime");
    await new Promise((resolve) => {
      setTimeout(resolve, 1500);
    });
    const after = read("currentTime");
    return typeof before === "number" && typeof after === "number" && read("paused") === false && after > before;
  });
}

async function expectPlayingLive(player: Locator): Promise<void> {
  await expect(player).toHaveAttribute("data-live-state", "live", { timeout: GO_LIVE_TIMEOUT_MS });
  await expect.poll(() => isAdvancing(player), { timeout: GO_LIVE_TIMEOUT_MS }).toBe(true);
}

test("waits for the stream, starts by itself, plays it live and shows the ended screen", async ({ page }) => {
  const stream = await createStream("Player: live and ended", 0);
  const player = await openPlayer(page, stream.playbackId);

  await expect(player).toHaveAttribute("data-live-state", "waiting");
  await expect(screenOf(player)).toHaveText(/has not started yet/);

  const publisher = await LivePublisher.start(stream.publish.rtmpPublishUrl, "rtmp");
  try {
    await expectPlayingLive(player);
    await expect(screenOf(player)).toBeHidden();
    // The live badge (it seeks to the live edge), and no timeline or duration.
    await expect(player.locator("media-live-button")).toBeVisible();
    await expect(player.locator("media-time-slider, media-time")).toHaveCount(0);
    expect(await player.evaluate((element): unknown => Reflect.get(element, "duration"))).toBe(Infinity);
  } finally {
    await publisher.stop();
  }

  await expect(player).toHaveAttribute("data-live-state", "ended", { timeout: STATE_TIMEOUT_MS });
  await expect(screenOf(player)).toHaveText("The stream has ended.");
});

/** The DVR bar's seekable span (seconds), from its slider; 0 while it shows nothing. */
async function dvrSpan(player: Locator): Promise<number> {
  return player.locator("vidcastx-dvr-bar input[type=range]").evaluate((slider) => {
    if (!(slider instanceof HTMLInputElement) || slider.closest("[data-active]") === null) return 0;
    const span = Number(slider.max) - Number(slider.min);
    return Number.isFinite(span) ? span : 0;
  });
}

/** How far behind live the DVR bar says the viewer is, in whole seconds. */
async function behindLive(player: Locator): Promise<number> {
  return Number(await player.locator("vidcastx-dvr-bar").getAttribute("data-behind-live"));
}

test("seeks back on a DVR stream and returns to live with the live button", async ({ page }) => {
  // Two minutes of DVR: the test goes back about half a minute.
  const stream = await createStream("Player: DVR", 0, 120);
  const player = await openPlayer(page, stream.playbackId);
  const bar = player.locator("vidcastx-dvr-bar");

  const publisher = await LivePublisher.start(stream.publish.rtmpPublishUrl, "rtmp");
  try {
    await expectPlayingLive(player);
    // The bar shows the seekable range while the viewer watches live.
    await expect(bar).toHaveAttribute("data-active", "", { timeout: STATE_TIMEOUT_MS });
    await expect(bar).toHaveAttribute("data-at-live", "");
    // Let the stream build up history to go back into (the plain window is 12 s).
    await expect.poll(() => dvrSpan(player), { timeout: GO_LIVE_TIMEOUT_MS, intervals: [2000] }).toBeGreaterThan(30);

    // Back to the oldest moment still on the server, from the keyboard.
    const slider = bar.locator("input[type=range]");
    await slider.focus();
    await slider.press("Home");

    await expect.poll(() => behindLive(player), { timeout: STATE_TIMEOUT_MS }).toBeGreaterThanOrEqual(20);
    await expect(bar).not.toHaveAttribute("data-at-live", "");
    // It plays from back there, and stays behind live.
    await expect.poll(() => isAdvancing(player), { timeout: STATE_TIMEOUT_MS }).toBe(true);
    expect(await behindLive(player)).toBeGreaterThanOrEqual(15);
    await expect(player).toHaveAttribute("data-live-state", "live");

    // The live button takes the viewer back to live.
    await player.locator("media-live-button").click();
    await expect(bar).toHaveAttribute("data-at-live", "", { timeout: STATE_TIMEOUT_MS });
    expect(await behindLive(player)).toBeLessThan(15);
    await expect.poll(() => isAdvancing(player), { timeout: STATE_TIMEOUT_MS }).toBe(true);
  } finally {
    await publisher.stop();
  }
});

test("shows no DVR bar for a stream without a DVR window", async ({ page }) => {
  const stream = await createStream("Player: no DVR", 0);
  const player = await openPlayer(page, stream.playbackId);

  const publisher = await LivePublisher.start(stream.publish.rtmpPublishUrl, "rtmp");
  try {
    await expectPlayingLive(player);
    await expect(player.locator("vidcastx-dvr-bar")).not.toHaveAttribute("data-active", "");
    await expect(player.locator("vidcastx-dvr-bar")).toBeHidden();
  } finally {
    await publisher.stop();
  }
});

test("reconnects after the encoder drops and comes back", async ({ page }) => {
  const stream = await createStream("Player: drop", 60);
  const player = await openPlayer(page, stream.playbackId);

  const first = await LivePublisher.start(stream.publish.rtmpPublishUrl, "rtmp");
  try {
    await expectPlayingLive(player);
  } finally {
    await first.stop();
  }

  await expect(player).toHaveAttribute("data-live-state", "reconnecting", { timeout: STATE_TIMEOUT_MS });
  await expect(screenOf(player)).toHaveText(/Reconnecting/);

  const second = await LivePublisher.start(stream.publish.rtmpPublishUrl, "rtmp");
  try {
    await expectPlayingLive(player);
    await expect(screenOf(player)).toBeHidden();
  } finally {
    await second.stop();
  }
});

test("shows the disabled screen for a disabled stream", async ({ page }) => {
  const stream = await createStream("Player: disabled", 0);
  const disabled = await tenant.api.request("POST", `/api/v1/live-streams/${stream.id}/disable`);
  expect(disabled.ok).toBe(true);

  const player = await openPlayer(page, stream.playbackId);
  await expect(player).toHaveAttribute("data-live-state", "disabled");
  await expect(screenOf(player)).toHaveText("This stream is not available.");
});

test("the watch page and the embed show a live stream's screens and play it", async ({ context, page }) => {
  const stream = await createStream("Player: watch page and embed", 0);
  await page.goto(`/v/${stream.playbackId}`);
  const watchPlayer = page.locator("vidcastx-player");
  await expect(watchPlayer).toHaveAttribute("playback-id", stream.playbackId);
  await expect(watchPlayer).toHaveAttribute("data-live-state", "waiting");
  await expect(screenOf(watchPlayer)).toHaveText(/has not started yet/);
  await expect(page.getByText("This video is not ready to play yet.")).toHaveCount(0);

  const embed = await context.newPage();
  try {
    await embed.goto(`/embed/${stream.playbackId}`);
    const embedPlayer = embed.locator("vidcastx-player");
    await expect(embedPlayer).toHaveAttribute("data-live-state", "waiting");

    const publisher = await LivePublisher.start(stream.publish.rtmpPublishUrl, "rtmp");
    try {
      // Unmuted, the browser blocks the player's own start, so the viewer starts it (muted here).
      for (const [scope, player] of [
        [page, watchPlayer],
        [embed, embedPlayer],
      ] as const) {
        await expect(player).toHaveAttribute("data-live-state", "live", { timeout: GO_LIVE_TIMEOUT_MS });
        await expect(screenOf(player)).toBeHidden();
        await expect(player.locator("media-live-button")).toBeVisible();
        const video = playerVideo(scope);
        await play(video);
        await expectPlaying(video);
      }
    } finally {
      await publisher.stop();
    }

    for (const player of [watchPlayer, embedPlayer]) {
      await expect(player).toHaveAttribute("data-live-state", "ended", { timeout: STATE_TIMEOUT_MS });
      await expect(screenOf(player)).toHaveText("The stream has ended.");
    }
  } finally {
    await embed.close();
  }
});
