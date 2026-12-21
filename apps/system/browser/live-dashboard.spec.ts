/**
 * The live stream pages (L6): an owner creates a stream in the dashboard, copies its RTMP URL from
 * the one-time key dialog, and FFmpeg pushes a generated (`lavfi`) stream to it. The stream page
 * sees it go live: the status, the encoder's health measured by the live worker, the preview
 * player playing it, and the session; "End now" ends the session from the dashboard.
 */
import { expect, test } from "@playwright/test";

import { newTenant } from "../src/lib/api-client.ts";
import { LivePublisher } from "../src/lib/live-publisher.ts";
import { signInAs } from "./helpers.ts";

/** From the encoder connecting to the dashboard showing the stream live: MediaMTX, the first segments, a 5 s poll. */
const GO_LIVE_TIMEOUT_MS = 90_000;
/** The first health sample: the worker reads 6 s of the stream after the dashboard first asks. */
const HEALTH_TIMEOUT_MS = 60_000;

test("an owner creates a live stream, streams to it with FFmpeg and sees it go live", async ({ page }) => {
  const tenant = await newTenant("live-ui");
  await signInAs(page, tenant);
  await page.goto("/live/streams");
  await expect(page.getByText("No live streams yet")).toBeVisible();

  await page.getByRole("button", { name: "New live stream" }).click();
  const dialog = page.getByRole("dialog", { name: "Create a live stream" });
  await dialog.getByLabel("Name").fill("Dashboard launch");
  await dialog.getByRole("radio", { name: /^Public/ }).click();
  await dialog.getByRole("radio", { name: /^Passthrough/ }).click();
  await dialog.getByRole("button", { name: "Create live stream" }).click();

  // The key, shown once.
  const reveal = page.getByRole("alertdialog", { name: "Your new live stream" });
  await expect(reveal.getByText(/only time the stream key is shown/)).toBeVisible();
  const rtmpPublishUrl = await reveal.getByLabel("RTMP URL (FFmpeg)").inputValue();
  expect(rtmpPublishUrl).toMatch(/^rtmp:\/\/.+\/live\/ls_[0-9A-Za-z]{21}\?pass=ls_/);
  const streamKey = new URL(rtmpPublishUrl).searchParams.get("pass") ?? "";
  await reveal.getByRole("button", { name: "I have saved it" }).click();

  // The stream page: idle, the key masked, nothing to measure yet.
  await expect(page).toHaveURL(/\/live\/ls_[0-9A-Za-z]{21}$/);
  await expect(page.getByRole("heading", { name: "Dashboard launch" })).toBeVisible();
  await expect(page.locator('[data-status="idle"]').first()).toBeVisible();
  await expect(page.getByLabel("Stream key")).not.toHaveValue(/pass=/);
  await expect(page.locator("body")).not.toContainText(streamKey);
  await expect(page.getByText(/show here while the encoder is connected/)).toBeVisible();

  const publisher = await LivePublisher.start(rtmpPublishUrl, "rtmp");
  try {
    await expect(page.locator('[data-status="active"]').first()).toBeVisible({ timeout: GO_LIVE_TIMEOUT_MS });

    // Health from the live worker: the publisher sends 640x360 at 30 fps with 2 s keyframes.
    await expect(page.getByText("640×360")).toBeVisible({ timeout: HEALTH_TIMEOUT_MS });
    const cell = (label: string) => page.locator("dl > div").filter({ hasText: label });
    await expect(cell("Frame rate")).toHaveText(/(29|30)(\.\d+)?fps$/);
    await expect(cell("Video bitrate")).toContainText("Mb/s");
    await expect(page.getByText(/keyframe interval to 2 s/)).toBeHidden();

    // The preview plays it live.
    const player = page.locator("vidcastx-player");
    await expect(player).toHaveAttribute("data-live-state", "live", { timeout: GO_LIVE_TIMEOUT_MS });

    // The open session.
    await page.getByRole("tab", { name: /Sessions/ }).click();
    await expect(page.getByRole("row", { name: /Live now/ })).toBeVisible();

    await page.getByRole("button", { name: "Stream actions" }).click();
    await page.getByRole("menuitem", { name: "End now" }).click();
    const confirm = page.getByRole("alertdialog", { name: "End the session now?" });
    await confirm.getByRole("button", { name: "End now" }).click();
    await expect(page.locator('[data-status="idle"]').first()).toBeVisible({ timeout: GO_LIVE_TIMEOUT_MS });
    await expect(page.getByRole("row", { name: /Ended from the dashboard or API/ })).toBeVisible({
      timeout: 30_000,
    });
  } finally {
    await publisher.stop();
  }

  // Back on the list, the stream is there.
  await page.getByRole("link", { name: "Live streams", exact: true }).first().click();
  await expect(page.getByRole("row", { name: /Dashboard launch/ })).toBeVisible();
});
