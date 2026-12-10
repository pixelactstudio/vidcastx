/** Upload a file from the library, watch its progress, and see it through transcoding. */
import { expect, test } from "@playwright/test";

import { urls } from "../src/config.ts";
import { newTenant, testClipFile } from "../src/lib/api-client.ts";
import { signInAs } from "./helpers.ts";

test("a member uploads a video with progress and it becomes ready", async ({ page }) => {
  const tenant = await newTenant("upload-ui");
  const clip = await testClipFile();
  await signInAs(page, tenant);

  // Hold each part on its way to storage for a moment, so the progress bar is on screen long enough to see.
  await page.route(`${urls.storage}/**`, async (route) => {
    if (route.request().method() === "PUT") await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });

  await page.getByRole("button", { name: "Upload", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Upload a video" });
  const chooser = page.waitForEvent("filechooser");
  await dialog.getByRole("button", { name: "Choose files" }).click();
  await (await chooser).setFiles(clip);
  await dialog.getByLabel("Title").fill("Uploaded from the browser");
  await dialog.getByLabel("Visibility").selectOption("public");
  await dialog.getByRole("button", { name: "Upload", exact: true }).click();

  await expect(dialog.getByRole("progressbar")).toBeVisible();
  await dialog.getByRole("link", { name: "Open video" }).click();

  await expect(page.getByRole("heading", { name: "Uploaded from the browser" })).toBeVisible();
  // The processing steps (whose last step is also called "Ready") show until the video is ready, then go.
  await expect(page.getByRole("list", { name: "Processing steps" })).toBeHidden({ timeout: 4 * 60_000 });
  await expect(page.getByText("Ready", { exact: true }).first()).toBeVisible();
});
