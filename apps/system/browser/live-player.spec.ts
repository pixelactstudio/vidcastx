/**
 * The player's live mode (L5) on the public pages, which render `<vidcastx-player>` from
 * `@vidcastx/player`. FFmpeg pushes a generated (`lavfi`) stream to MediaMTX; the live worker and
 * the API (L2–L4) turn it into HLS. On the watch page the player waits for the stream and starts by
 * itself, plays it live, shows the ended screen when the encoder stops, reconnects after a drop,
 * and shows the disabled screen. With a DVR window (L8) the viewer seeks back on the player's DVR
 * bar and returns to live with the live button. The last test drives the watch page and the embed together.
 */
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import { z } from "zod";

import type { Tenant } from "../src/lib/api-client.ts";
import { newTenant } from "../src/lib/api-client.ts";
import { parseJson } from "../src/lib/http.ts";
import { LivePublisher } from "../src/lib/live-publisher.ts";
import { expectPlaying, play, playerVideo } from "./helpers.ts";

/** From the encoder connecting to the stream playing: MediaMTX, the live worker's first segments, the API. */
const GO_LIVE_TIMEOUT_MS = 90_000;
/** A status change reaches the player within one poll (10 s while live) plus the API's own detection. */
const STATE_TIMEOUT_MS = 60_000;

// The player starts a stream by itself when it goes live. Chromium blocks that without a gesture
// unless the video is muted, and the public pages play with sound: lift the policy for this file.
test.use({ launchOptions: { args: ["--autoplay-policy=no-user-gesture-required"] } });

const StreamSchema = z.object({
  id: z.string(),
  playbackId: z.string(),
  publish: z.object({ rtmpPublishUrl: z.string() }),
});
type Stream = z.infer<typeof StreamSchema>;

let tenant: Tenant;

test.beforeAll(async () => {
  tenant = await newTenant("live-player");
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

/** Opens the stream's watch page and returns its player. */
async function openPlayer(page: Page, playbackId: string): Promise<Locator> {
  await page.goto(`/v/${playbackId}`);
  const player = page.locator("vidcastx-player");
  await expect(player).toHaveAttribute("playback-id", playbackId);
  return player;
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
    // The slider sits in the bar's shadow root: `closest` would stop there, so ask the host.
    const root = slider.getRootNode();
    const active = root instanceof ShadowRoot && root.host instanceof HTMLElement && "active" in root.host.dataset;
    if (!(slider instanceof HTMLInputElement) || !active) return 0;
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

    // The live button takes the viewer back to live (hovering brings the controls back first).
    await player.hover();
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
  const watchPlayer = await openPlayer(page, stream.playbackId);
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
      // Both pages play it; play() is a no-op when the player already started it.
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
