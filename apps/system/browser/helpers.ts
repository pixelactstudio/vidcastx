import type { FrameLocator, Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { z } from "zod";

import type { Tenant } from "../src/lib/api-client.ts";
import { urls } from "../src/config.ts";
import { cookiePairs, signIn } from "../src/lib/api-client.ts";
import { parseJson, waitFor } from "../src/lib/http.ts";

/**
 * Signs a user in for a test about something else: through the API, handing the session cookies to
 * the browser. (account.spec.ts covers the sign-in form itself; going through it in every test would
 * trip the per-IP sign-in rate limit.)
 */
export async function signInAs(page: Page, credentials: { email: string; password: string }): Promise<void> {
  const session = await signIn(credentials.email, credentials.password);
  await page.context().addCookies(cookiePairs(session).map((cookie) => ({ ...cookie, url: urls.app })));
  await page.goto("/library");
  await expect(page).toHaveURL(/\/library/);
}

/**
 * Submits an auth form with `button`, then submits it again while Better-Auth answers "Too many
 * requests", the way a person would, until `done` passes. Every test signs up and signs in from one
 * IP, and Better-Auth allows only a few of those per IP every 10 seconds.
 */
export async function submitPolitely(page: Page, button: Locator, done: () => Promise<void>): Promise<void> {
  await button.click();
  await expect(async () => {
    if (await page.getByText(/too many requests/i).isVisible()) await button.click();
    await done();
  }).toPass({ timeout: 90_000, intervals: [2000, 5000, 10_000] });
}

/** Waits until the AI run of a video has completed (chapters and transcript exist). */
export async function waitForAi(tenant: Tenant, videoId: string): Promise<void> {
  await waitFor("the AI run to complete", 120_000, async () => {
    const insights = await parseJson(
      await tenant.api.request("GET", `/api/v1/videos/${videoId}/insights`),
      z.object({ status: z.string() }),
      "read insights",
    );
    if (insights.status === "failed") throw new Error("the AI run failed");
    return insights.status === "completed" ? true : null;
  });
}

/**
 * The media element inside `<vidcastx-player>` (@vidcastx/player). Video.js renders it in the open
 * shadow root of `<hlsjs-video>`, which Playwright's CSS locators reach into.
 */
export function playerVideo(scope: Page | FrameLocator): Locator {
  return scope.locator("vidcastx-player video");
}

/** The playhead of `video`, once it has moved past `after` seconds. */
export async function expectPlaying(video: Locator, after = 0.5): Promise<void> {
  await expect
    .poll(async () => video.evaluate((element: HTMLVideoElement) => element.currentTime), { timeout: 30_000 })
    .toBeGreaterThan(after);
}

/** Starts playback through the media element (Chromium blocks unmuted autoplay without a gesture). */
export async function play(video: Locator): Promise<void> {
  await video.evaluate(async (element: HTMLVideoElement) => {
    element.muted = true;
    await element.play();
  });
}

export async function currentTime(video: Locator): Promise<number> {
  return video.evaluate((element: HTMLVideoElement) => element.currentTime);
}
