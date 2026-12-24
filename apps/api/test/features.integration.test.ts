import { app } from "@server/app";
import { features } from "@server/lib/features";
import { setWebhookEnqueuer } from "@server/webhooks/emit";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { db } from "@vidcastx/database/client";
import { webhookDeliveries } from "@vidcastx/database/schema/webhook-schema";

import { api, useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";

useTestApp();

let enqueued: string[] = [];
beforeEach(() => {
  enqueued = [];
  setWebhookEnqueuer((deliveryId) => {
    enqueued.push(deliveryId);
    return Promise.resolve();
  });
});
afterEach(() => {
  features.mcp = true;
  features.urlIngest = true;
  features.webhooks = true;
});

function request(path: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) {
  return app.handle(new Request(`http://localhost${path}`, init));
}

function createVideo(headers: Record<string, string>, body: object) {
  return request("/api/v1/videos", {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("subsystem switches (CFGP-13)", () => {
  it("answers 404 on /mcp with MCP_ENABLED=false", async () => {
    features.mcp = false;
    const res = await request("/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    expect(res.status).toBe(404);
  });

  it("answers 404 on every webhook route with WEBHOOKS_ENABLED=false, and sends no event", async () => {
    const owner = await createSession();
    const { status } = await api.v1.webhooks.post({ url: "https://93.184.216.34/hooks" }, { headers: owner.headers });
    expect(status).toBe(200);
    features.webhooks = false;

    expect((await request("/api/v1/webhooks", { headers: owner.headers })).status).toBe(404);
    expect((await request("/api/v1/webhooks/wh_missing", { headers: owner.headers })).status).toBe(404);
    expect((await createVideo(owner.headers, { filename: "clip.mp4" })).status).toBe(200);
    expect(enqueued).toEqual([]);
    expect(await db.select().from(webhookDeliveries)).toEqual([]);
  });

  it("refuses an upload from a URL with URL_INGEST_ENABLED=false, and still accepts a file upload", async () => {
    const owner = await createSession();
    features.urlIngest = false;

    const refused = await createVideo(owner.headers, { input: { url: "https://93.184.216.34/video.mp4" } });
    expect(refused.status).toBe(400);
    expect(await refused.json()).toEqual({ error: "Upload from a URL is turned off on this server" });
    expect((await createVideo(owner.headers, { filename: "clip.mp4" })).status).toBe(200);
  });
});
