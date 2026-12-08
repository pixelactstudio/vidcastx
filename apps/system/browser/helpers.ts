import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { z } from "zod";

import type { Tenant } from "../src/lib/api-client.ts";
import { parseJson, waitFor } from "../src/lib/http.ts";

/** Signs a user in through the sign-in form and waits for the library. */
export async function signIn(page: Page, credentials: { email: string; password: string }): Promise<void> {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(credentials.email);
  await page.getByLabel("Password").fill(credentials.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/library/);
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

/** The playhead of the first `<video>` in `scope`, once it has moved past `after` seconds. */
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
