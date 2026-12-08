import { defineConfig, devices } from "@playwright/test";

import { urls } from "./src/config.ts";
import { env } from "./src/env.ts";

/**
 * The browser suite: the web app in Chromium against the running system stack. `src/run.ts` starts
 * the stack; run it through `pnpm test:system:browser`. Traces, screenshots and videos of failed
 * tests land in artifacts/playwright, the HTML report in artifacts/playwright-report.
 */
export default defineConfig({
  testDir: "./browser",
  outputDir: "./artifacts/playwright",
  fullyParallel: true,
  workers: 3,
  retries: env.CI ? 1 : 0,
  forbidOnly: env.CI,
  timeout: 5 * 60_000,
  expect: { timeout: 20_000 },
  reporter: [["list"], ["html", { outputFolder: "./artifacts/playwright-report", open: "never" }]],
  use: {
    baseURL: urls.app,
    // A stuck click or navigation fails here instead of using up the whole test timeout, so a retry gets its turn.
    actionTimeout: 30_000,
    navigationTimeout: 30_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  // `channel: "chromium"` runs the full Chromium build in new headless mode. The default headless
  // shell cannot decode H.264/AAC, so HLS playback fails in it with "no supported source".
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], channel: "chromium" } }],
});
