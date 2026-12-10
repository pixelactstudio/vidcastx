import { app } from "@server/app";
import { dispatchQueuedVideos } from "@server/modules/internal/dispatcher";
import { reapStaleVideos } from "@server/modules/internal/reaper";
import { describe, expect, it } from "vitest";

import { insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";
import { addWebhookEndpoint, deliveredEventTypes, useRecordedWebhooks } from "./helpers/webhook-events";

useTestApp();
useRecordedWebhooks();

const ORIGIN = "https://customer.example";

async function ownerWithEndpoint() {
  const owner = await createSession();
  return { owner, endpointId: await addWebhookEndpoint(owner.orgId) };
}

/** A request from the customer's page to a direct upload URL (token auth, CORS origin). */
async function browser(url: string, path: string, method: string, body: unknown): Promise<Response> {
  return app.handle(
    new Request(`${url}${path}`, {
      method,
      headers: { origin: ORIGIN, "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

describe("video.failed from every path that fails a video (KNOWN-02)", () => {
  it("the dispatcher, for a queued video without a source", async () => {
    const { owner, endpointId } = await ownerWithEndpoint();
    await insertVideo(owner.orgId, { status: "queued", masterAccessUrl: null, uploaderId: owner.userId });

    await dispatchQueuedVideos(() => Promise.resolve());

    expect(await deliveredEventTypes(endpointId)).toEqual(["video.failed"]);
  });

  it("the stale-job reaper, once a video ran out of re-queues", async () => {
    const { owner, endpointId } = await ownerWithEndpoint();
    await insertVideo(owner.orgId, {
      status: "processing",
      requeueCount: 2,
      updatedAt: new Date(Date.now() - 3 * 60 * 60_000),
    });

    const result = await reapStaleVideos({ timeoutMs: 60 * 60_000, maxRequeues: 2 });

    expect(result.failed).toBe(1);
    expect(await deliveredEventTypes(endpointId)).toEqual(["video.failed"]);
  });

  it("an aborted multipart upload from the dashboard or an API key", async () => {
    const { owner, endpointId } = await ownerWithEndpoint();
    const video = await insertVideo(owner.orgId);
    const multipart = api.v1.videos({ id: video.id }).multipart;
    const { data: init } = await multipart.init.post({ contentType: "video/mp4" }, { headers: owner.headers });

    const { status } = await multipart.abort.delete({ uploadId: init?.uploadId ?? "" }, { headers: owner.headers });

    expect(status).toBe(200);
    expect(await deliveredEventTypes(endpointId)).toEqual(["video.failed"]);
  });
});

describe("direct upload events (KNOWN-02)", () => {
  it("sends video.created with upload.created when a direct upload creates its draft", async () => {
    const { owner, endpointId } = await ownerWithEndpoint();

    const { status } = await api.v1.uploads.post({ corsOrigin: ORIGIN }, { headers: owner.headers });

    expect(status).toBe(200);
    expect((await deliveredEventTypes(endpointId)).toSorted()).toEqual(["upload.created", "video.created"]);
  });

  it("sends upload.errored and video.failed when the browser aborts", async () => {
    const { owner, endpointId } = await ownerWithEndpoint();
    const { data: created } = await api.v1.uploads.post({ corsOrigin: ORIGIN }, { headers: owner.headers });
    const url = created?.url ?? "";
    const init = await browser(url, "/multipart/init", "POST", { contentType: "video/mp4" });
    const body: unknown = await init.json();
    if (!body || typeof body !== "object" || !("uploadId" in body) || typeof body.uploadId !== "string") {
      throw new TypeError("init returned no uploadId");
    }
    const { uploadId } = body;

    const aborted = await browser(url, "/multipart/abort", "DELETE", { uploadId });

    expect(aborted.status).toBe(200);
    const after = (await deliveredEventTypes(endpointId)).filter((type) => type !== "upload.created");
    expect(after.toSorted()).toEqual(["upload.errored", "video.created", "video.failed"]);
  });
});
