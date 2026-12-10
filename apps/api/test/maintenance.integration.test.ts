import { app } from "@server/app";
import { maintenance } from "@server/lib/maintenance";
import { dispatcherCronPlugin } from "@server/modules/internal/cron";
import { dispatchFairly } from "@server/modules/internal/dispatcher";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videos } from "@vidcastx/database/schema/video-schema";
import { insertVideo } from "@vidcastx/testing/fixtures";

import { useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";

useTestApp();

beforeAll(() => {
  // The schedules start with the import; the test runs the dispatcher by hand.
  for (const job of Object.values(dispatcherCronPlugin.store.cron)) job.stop();
});
afterEach(() => {
  maintenance.mode = "off";
});

function request(path: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) {
  return app.handle(new Request(`http://localhost${path}`, init));
}

describe("read-only maintenance (CFGP-23)", () => {
  it("refuses changes through /api/v1 with 503 and keeps reads working", async () => {
    const owner = await createSession();
    maintenance.mode = "read-only";

    const refused = await request("/api/v1/videos", {
      method: "POST",
      headers: { ...owner.headers, "content-type": "application/json" },
      body: JSON.stringify({ filename: "clip.mp4" }),
    });
    expect(refused.status).toBe(503);
    expect(refused.headers.get("retry-after")).toBe("300");
    expect(await refused.json()).toMatchObject({ error: expect.stringContaining("read-only maintenance") });

    expect((await request("/api/v1/videos", { headers: owner.headers })).status).toBe(200);
    expect((await request("/health")).status).toBe(200);
  });

  it("pauses the dispatcher", async () => {
    const owner = await createSession();
    const video = await insertVideo(owner.orgId, { status: "queued", masterAccessUrl: `raw/${owner.orgId}/a.mp4` });
    maintenance.mode = "read-only";

    await dispatchFairly();

    const [row] = await db.select({ status: videos.status }).from(videos).where(eq(videos.id, video.id));
    expect(row?.status).toBe("queued");
  });
});
