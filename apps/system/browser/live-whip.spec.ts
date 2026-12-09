/**
 * Going live from the browser (L10): an owner opens a stream's broadcast page, Chromium's fake camera
 * and microphone (a test pattern and a beep) are captured and published over WebRTC (WHIP) to
 * MediaMTX with a publish token from the API, never the stream key. The live worker turns it into
 * HLS like any encoder's stream, the dashboard sees it go live and its preview player plays it, and
 * stopping the broadcast ends the session.
 */
import type { Locator } from "@playwright/test";
import { expect, test } from "@playwright/test";
import { z } from "zod";

import { urls } from "../src/config.ts";
import { newTenant } from "../src/lib/api-client.ts";
import { parseJson } from "../src/lib/http.ts";
import { signInAs } from "./helpers.ts";

/** From the browser connecting to viewers watching: MediaMTX, the ladder's first segments, a 5 s poll. */
const GO_LIVE_TIMEOUT_MS = 120_000;
/** The encoder leaving reaches the dashboard: MediaMTX notices, the API moves the stream, a 5 s poll. */
const END_TIMEOUT_MS = 60_000;

test.use({
  // Chromium's fake devices, and no permission prompt for them.
  launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
  permissions: ["camera", "microphone"],
});

const StreamSchema = z.object({
  id: z.string(),
  playbackId: z.string(),
  playbackUrl: z.string(),
  ingest: z.object({ serverId: z.string() }),
});

/** Each ingest server's WebRTC address (compose/live-servers.yml): the browser publishes to the stream's own. */
const WEBRTC_OF_SERVER: Partial<Record<string, string>> = { a: urls.webrtc, b: urls.webrtcB };

const PublishTokenSchema = z.object({
  token: z.string(),
  expiresAt: z.string(),
  whipUrl: z.string(),
  iceServers: z.array(z.object({ urls: z.array(z.string()) })),
});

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

test("an owner goes live from the browser with the fake camera, and the stream plays", async ({ page, context }) => {
  const tenant = await newTenant("live-whip");
  // Standard mode: browsers send Opus audio, which the ladder re-encodes to AAC. No reconnect window,
  // so stopping ends the session at once.
  const stream = await parseJson(
    await tenant.api.request("POST", "/api/v1/live-streams", {
      name: "Browser broadcast",
      visibility: "public",
      mode: "standard",
      reconnectWindowSeconds: 0,
    }),
    StreamSchema,
    "create a live stream",
  );

  // The same token flow third-party apps use: an API key asks, the answer says where to send the offer.
  const target = await parseJson(
    await tenant.api.request("POST", `/api/v1/live-streams/${stream.id}/publish-token`, {}),
    PublishTokenSchema,
    "create a publish token",
  );
  expect(target.whipUrl).toBe(`${WEBRTC_OF_SERVER[stream.ingest.serverId] ?? "?"}/live/${stream.id}/whip`);

  await signInAs(page, tenant);
  await page.goto(`/live/${stream.id}`);
  await page.getByRole("link", { name: "Go live from the browser" }).click();
  await expect(page).toHaveURL(new RegExp(`/live/${stream.id}/broadcast$`));
  await expect(page.getByRole("heading", { name: "Broadcast · Browser broadcast" })).toBeVisible();
  await expect(page.locator('[data-status="idle"]').first()).toBeVisible();

  // A viewer waits on the dashboard before the broadcast starts: the player starts by itself when the
  // stream goes live (one opened on a stream already live waits for a click, as browsers block autoplay).
  const viewer = await context.newPage();
  await viewer.goto(`/live/${stream.id}`);
  const player = viewer.locator("vidcastx-player");
  await expect(player).toHaveAttribute("data-live-state", "waiting", { timeout: END_TIMEOUT_MS });
  await page.bringToFront();

  await page.getByRole("button", { name: "Use camera" }).click();
  await expect(page.locator("[data-broadcast-phase]")).toHaveAttribute("data-broadcast-phase", "ready");
  await page.getByRole("button", { name: "Go live" }).click();
  await expect(page.locator("[data-broadcast-phase]")).toHaveAttribute("data-broadcast-phase", "live", {
    timeout: 30_000,
  });
  await expect(page.getByText("Could not broadcast")).toBeHidden();

  // Viewers: the stream goes active, its playlist is served once the first segments are written,
  // and the dashboard's preview player plays it.
  await expect(page.locator('[data-status="active"]').first()).toBeVisible({ timeout: GO_LIVE_TIMEOUT_MS });
  await expect
    .poll(
      async () => {
        const playlist = await fetch(stream.playbackUrl);
        return playlist.ok ? await playlist.text() : `HTTP ${String(playlist.status)}`;
      },
      { timeout: GO_LIVE_TIMEOUT_MS },
    )
    .toContain("#EXTM3U");

  await viewer.bringToFront();
  await expect(player).toHaveAttribute("data-live-state", "live", { timeout: GO_LIVE_TIMEOUT_MS });
  await expect.poll(() => isAdvancing(player), { timeout: GO_LIVE_TIMEOUT_MS }).toBe(true);
  await expect(viewer.getByRole("row", { name: /Live now/ })).toBeVisible();

  // Stop: the session ends and the stream is idle again.
  await page.getByRole("button", { name: "Stop broadcasting" }).click();
  await expect(page.locator("[data-broadcast-phase]")).toHaveAttribute("data-broadcast-phase", "ready");
  await expect(page.locator('[data-status="idle"]').first()).toBeVisible({ timeout: END_TIMEOUT_MS });
});
