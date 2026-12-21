import type { SubscribableEventType } from "@server/webhooks/events";
import { app } from "@server/app";
import { dispatcherCronPlugin } from "@server/modules/internal/cron";
import { signM2MToken } from "@server/modules/internal/token";
import { setWebhookEnqueuer } from "@server/webhooks/emit";
import { webhookSettings } from "@server/webhooks/settings";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { organization } from "@vidcastx/database/schema/auth-schema";
import { uploads } from "@vidcastx/database/schema/upload-schema";
import { webhookDeliveries } from "@vidcastx/database/schema/webhook-schema";
import { redis } from "@vidcastx/redis";
import { insertAsset, insertFolder, insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "../helpers/app";
import { createSession } from "../helpers/auth";

useTestApp();

/** Delivery ids handed to the queue, instead of BullMQ. */
let enqueued: string[] = [];
beforeEach(() => {
  enqueued = [];
  setWebhookEnqueuer((deliveryId) => {
    enqueued.push(deliveryId);
    return Promise.resolve();
  });
  // Route tests use public-looking literal IPs so no DNS is involved.
  webhookSettings.allowPrivateUrls = false;
});
afterEach(() => {
  webhookSettings.allowPrivateUrls = false;
});

const PUBLIC_URL = "https://93.184.216.34/hooks/vidcastx";

async function createEndpoint(
  headers: { cookie: string },
  body: { url?: string; events?: SubscribableEventType[] } = {},
) {
  const { data, status } = await api.v1.webhooks.post(
    { url: body.url ?? PUBLIC_URL, events: body.events, description: "Primary" },
    { headers },
  );
  if (status !== 200 || !data) throw new Error(`could not create webhook (status ${String(status)})`);
  return data;
}

async function deliveriesOf(endpointId: string) {
  return db.select().from(webhookDeliveries).where(eq(webhookDeliveries.endpointId, endpointId));
}

describe("webhook endpoint CRUD", () => {
  it("creates an endpoint and shows its secret only on create", async () => {
    const owner = await createSession();
    const created = await createEndpoint(owner.headers, { events: ["video.ready"] });

    expect(created.id).toMatch(/^wh_/);
    expect(created.secret).toMatch(/^whsec_/);
    expect(created.events).toEqual(["video.ready"]);
    expect(created.enabled).toBe(true);
    expect(created.description).toBe("Primary");

    const { data: listed } = await api.v1.webhooks.get({ headers: owner.headers });
    expect(listed?.webhooks.map((w) => w.id)).toEqual([created.id]);
    expect(JSON.stringify(listed)).not.toContain(created.secret);

    const { data: one } = await api.v1.webhooks({ id: created.id }).get({ headers: owner.headers });
    expect(one?.url).toBe(PUBLIC_URL);
    expect(JSON.stringify(one)).not.toContain(created.secret);
  });

  it("updates and deletes an endpoint", async () => {
    const owner = await createSession();
    const created = await createEndpoint(owner.headers);

    const { data: updated, status } = await api.v1
      .webhooks({ id: created.id })
      .patch({ enabled: false, events: ["video.failed"], description: null }, { headers: owner.headers });
    expect(status).toBe(200);
    expect(updated?.enabled).toBe(false);
    expect(updated?.events).toEqual(["video.failed"]);
    expect(updated?.description).toBeNull();

    expect((await api.v1.webhooks({ id: created.id }).delete(undefined, { headers: owner.headers })).status).toBe(200);
    expect((await api.v1.webhooks({ id: created.id }).get({ headers: owner.headers })).status).toBe(404);
  });

  it("rotates the signing secret", async () => {
    const owner = await createSession();
    const created = await createEndpoint(owner.headers);

    const { data } = await api.v1.webhooks({ id: created.id })["rotate-secret"].post(undefined, {
      headers: owner.headers,
    });
    expect(data?.secret).toMatch(/^whsec_/);
    expect(data?.secret).not.toBe(created.secret);
  });

  it("accepts the upload events", async () => {
    const owner = await createSession();
    const events = ["upload.created", "upload.completed", "upload.cancelled", "upload.timed_out"] as const;

    const created = await createEndpoint(owner.headers, { events: [...events] });

    expect(created.events).toEqual(events);
  });

  it("accepts the video.created, video.updated and video.processing events", async () => {
    const owner = await createSession();
    const created = await createEndpoint(owner.headers, {
      events: ["video.created", "video.updated", "video.processing"],
    });
    expect(created.events).toEqual(["video.created", "video.updated", "video.processing"]);
  });

  it("rejects unknown event types", async () => {
    const owner = await createSession();
    const { status } = await api.v1.webhooks.post(
      { url: PUBLIC_URL, events: ["video.exploded"] },
      { headers: owner.headers },
    );
    expect(status).toBe(400);
  });

  it("rejects URLs that point at private networks (SSRF)", async () => {
    const owner = await createSession();
    for (const url of ["http://127.0.0.1:4001/api", "http://169.254.169.254/latest/meta-data", "http://[::1]/x"]) {
      const { status, error } = await api.v1.webhooks.post({ url }, { headers: owner.headers });
      expect(status).toBe(400);
      expect(JSON.stringify(error?.value)).toContain("private");
    }

    const created = await createEndpoint(owner.headers);
    const { status } = await api.v1
      .webhooks({ id: created.id })
      .patch({ url: "http://10.0.0.8/hook" }, { headers: owner.headers });
    expect(status).toBe(400);
  });

  it("allows private URLs when the operator opts in", async () => {
    webhookSettings.allowPrivateUrls = true;
    const owner = await createSession();
    const created = await createEndpoint(owner.headers, { url: "http://127.0.0.1:9999/hook" });
    expect(created.url).toBe("http://127.0.0.1:9999/hook");
  });

  it("is limited to owners, admins and API keys", async () => {
    const owner = await createSession();
    const member = await createSession({ role: "member", orgId: owner.orgId });
    const admin = await createSession({ role: "admin", orgId: owner.orgId });

    expect((await api.v1.webhooks.get({ headers: member.headers })).status).toBe(403);
    expect((await api.v1.webhooks.post({ url: PUBLIC_URL }, { headers: member.headers })).status).toBe(403);
    expect((await api.v1.webhooks.get({ headers: admin.headers })).status).toBe(200);

    const { data: key } = await api.v1["api-keys"].post({ name: "ci" }, { headers: owner.headers });
    const viaKey = await api.v1.webhooks.post(
      { url: PUBLIC_URL },
      { headers: { authorization: `Bearer ${key?.secret ?? ""}` } },
    );
    expect(viaKey.status).toBe(200);
  });

  it("hides other organizations' endpoints", async () => {
    const owner = await createSession();
    const other = await createSession();
    const created = await createEndpoint(owner.headers);

    expect((await api.v1.webhooks({ id: created.id }).get({ headers: other.headers })).status).toBe(404);
    expect((await api.v1.webhooks({ id: created.id }).delete(undefined, { headers: other.headers })).status).toBe(404);
    expect((await api.v1.webhooks.get({ headers: other.headers })).data?.webhooks).toEqual([]);
  });
});

describe("test events and the delivery log", () => {
  it("queues a webhook.test delivery and lists it", async () => {
    const owner = await createSession();
    const created = await createEndpoint(owner.headers, { events: ["video.ready"] });

    const { data, status } = await api.v1.webhooks({ id: created.id }).test.post(undefined, {
      headers: owner.headers,
    });
    expect(status).toBe(200);
    expect(enqueued).toEqual([data?.deliveryId ?? ""]);

    const { data: log } = await api.v1.webhooks({ id: created.id }).deliveries.get({
      query: {},
      headers: owner.headers,
    });
    expect(log?.deliveries).toHaveLength(1);
    const [delivery] = log?.deliveries ?? [];
    expect(delivery?.eventType).toBe("webhook.test");
    expect(delivery?.status).toBe("pending");
    expect(delivery?.attemptCount).toBe(0);
  });
});

describe("event fan-out", () => {
  let workerToken = "";
  beforeAll(async () => {
    // Signed directly: the token endpoint's rate limit is shared by every suite in the run.
    workerToken = await signM2MToken("worker-transcoder");
  });
  const worker = () => ({ headers: { authorization: `Bearer ${workerToken}` } });

  it("sends video.ready to every matching enabled endpoint of the org", async () => {
    const owner = await createSession();
    const other = await createSession();
    const all = await createEndpoint(owner.headers);
    const readyOnly = await createEndpoint(owner.headers, { events: ["video.ready"] });
    const failedOnly = await createEndpoint(owner.headers, { events: ["video.failed"] });
    const disabled = await createEndpoint(owner.headers);
    await api.v1.webhooks({ id: disabled.id }).patch({ enabled: false }, { headers: owner.headers });
    const foreign = await createEndpoint(other.headers);

    const video = await insertVideo(owner.orgId, { status: "processing" });
    await insertAsset(video.id, "thumbnail", `processed/${owner.orgId}/${video.id}/thumb.jpg`);
    const { status } = await api.internal
      .videos({ id: video.id })
      .status.patch(
        { status: "ready", duration: 12, playbackKey: `processed/${owner.orgId}/${video.id}/master.m3u8` },
        worker(),
      );
    expect(status).toBe(200);

    expect(await deliveriesOf(all.id)).toHaveLength(1);
    expect(await deliveriesOf(readyOnly.id)).toHaveLength(1);
    expect(await deliveriesOf(failedOnly.id)).toHaveLength(0);
    expect(await deliveriesOf(disabled.id)).toHaveLength(0);
    expect(await deliveriesOf(foreign.id)).toHaveLength(0);
    expect(enqueued).toHaveLength(2);

    const [delivery] = await deliveriesOf(all.id);
    const [sameEvent] = await deliveriesOf(readyOnly.id);
    expect(delivery?.eventId).toMatch(/^evt_/);
    expect(sameEvent?.eventId).toBe(delivery?.eventId ?? "");
    expect(delivery?.eventType).toBe("video.ready");
    expect(delivery?.payload).toMatchObject({
      id: delivery?.eventId,
      type: "video.ready",
      data: { id: video.id, status: "ready", duration: 12 },
    });
    // Same allowlist as the API response: no internal columns.
    const payload = delivery?.payload as { data: Record<string, unknown> } | undefined;
    const data = payload?.data ?? {};
    for (const internal of ["orgId", "uploaderId", "errorReason", "masterAccessUrl"]) {
      expect(Object.keys(data)).not.toContain(internal);
    }
    expect(data.thumbnailUrl).toBeTypeOf("string");
  });

  it("sends nothing for an organization that has been soft-deleted", async () => {
    const owner = await createSession();
    const endpoint = await createEndpoint(owner.headers);
    await db.update(organization).set({ deletedAt: new Date() }).where(eq(organization.id, owner.orgId));

    const video = await insertVideo(owner.orgId, { status: "processing" });
    const { status } = await api.internal
      .videos({ id: video.id })
      .status.patch({ status: "ready", playbackKey: `processed/${owner.orgId}/${video.id}/master.m3u8` }, worker());
    expect(status).toBe(200);

    expect(await deliveriesOf(endpoint.id)).toHaveLength(0);
    expect(enqueued).toHaveLength(0);
  });

  it("sends video.failed with the coarse failure reason only", async () => {
    const owner = await createSession();
    const endpoint = await createEndpoint(owner.headers);
    const video = await insertVideo(owner.orgId, { status: "processing" });

    await api.internal
      .videos({ id: video.id })
      .status.patch({ status: "failed", errorReason: "ffmpeg exited 1 at /tmp/secret/path" }, worker());

    const [delivery] = await deliveriesOf(endpoint.id);
    expect(delivery?.eventType).toBe("video.failed");
    expect(JSON.stringify(delivery?.payload)).not.toContain("/tmp/secret/path");
    expect(delivery?.payload).toMatchObject({ data: { failureReason: "Processing failed" } });
  });

  it("sends video.processing once, when the transcoder starts, not on heartbeats", async () => {
    const owner = await createSession();
    const endpoint = await createEndpoint(owner.headers, { events: ["video.processing"] });
    const video = await insertVideo(owner.orgId, { status: "dispatched", externalId: "ext-1", passthrough: "pt" });

    await api.internal.videos({ id: video.id }).status.patch({ status: "processing" }, worker());
    await api.internal.videos({ id: video.id }).status.patch({ status: "processing" }, worker());
    await api.internal.videos({ id: video.id }).status.patch({ status: "processing" }, worker());

    const deliveries = await deliveriesOf(endpoint.id);
    expect(deliveries.map((d) => d.eventType)).toEqual(["video.processing"]);
    expect(deliveries[0]?.payload).toMatchObject({
      type: "video.processing",
      data: { id: video.id, status: "processing", externalId: "ext-1", passthrough: "pt" },
    });
  });

  it("sends video.created with the caller's externalId and passthrough", async () => {
    const owner = await createSession();
    const endpoint = await createEndpoint(owner.headers, { events: ["video.created"] });

    const { data } = await api.v1.videos.post(
      {
        filename: "clip.mp4",
        contentType: "video/mp4",
        title: "Intro",
        externalId: "lesson-1",
        passthrough: '{"a":1}',
      },
      { headers: owner.headers },
    );

    const deliveries = await deliveriesOf(endpoint.id);
    expect(deliveries.map((d) => d.eventType)).toEqual(["video.created"]);
    expect(deliveries[0]?.payload).toMatchObject({
      type: "video.created",
      data: { id: data?.data.id, title: "Intro", status: "draft", externalId: "lesson-1", passthrough: '{"a":1}' },
    });
  });

  it("does not send video.created when the create is refused", async () => {
    const owner = await createSession();
    const endpoint = await createEndpoint(owner.headers);

    await api.v1.videos.post({ filename: "payload.php", contentType: "video/mp4" }, { headers: owner.headers });
    expect(await deliveriesOf(endpoint.id)).toHaveLength(0);
  });

  it("sends video.updated with the new values", async () => {
    const owner = await createSession();
    const endpoint = await createEndpoint(owner.headers, { events: ["video.updated"] });
    const video = await insertVideo(owner.orgId, { externalId: "old" });

    await api.v1
      .videos({ id: video.id })
      .patch({ title: "Renamed", externalId: "new", passthrough: "data" }, { headers: owner.headers });

    const deliveries = await deliveriesOf(endpoint.id);
    expect(deliveries.map((d) => d.eventType)).toEqual(["video.updated"]);
    expect(deliveries[0]?.payload).toMatchObject({
      type: "video.updated",
      data: { id: video.id, title: "Renamed", externalId: "new", passthrough: "data" },
    });
  });

  it("does not send video.updated when the update is refused", async () => {
    const owner = await createSession();
    const other = await createSession();
    const endpoint = await createEndpoint(owner.headers);
    const video = await insertVideo(owner.orgId);
    const foreign = await insertFolder(other.orgId);

    const { status } = await api.v1
      .videos({ id: video.id })
      .patch({ folderId: foreign.id }, { headers: owner.headers });
    expect(status).toBe(400);
    expect(await deliveriesOf(endpoint.id)).toHaveLength(0);
  });

  it("sends video.trashed once when a video moves to the trash", async () => {
    const owner = await createSession();
    const endpoint = await createEndpoint(owner.headers);
    const video = await insertVideo(owner.orgId);

    await api.v1.videos({ id: video.id }).delete(undefined, { headers: owner.headers });
    await api.v1.videos({ id: video.id }).delete(undefined, { headers: owner.headers });

    const deliveries = await deliveriesOf(endpoint.id);
    expect(deliveries.map((d) => d.eventType)).toEqual(["video.trashed"]);
    expect(deliveries[0]?.payload).toMatchObject({ data: { id: video.id } });
    const payload = deliveries[0]?.payload as { data: { deletedAt: unknown } } | undefined;
    expect(payload?.data.deletedAt ?? null).not.toBeNull();
  });

  it("sends video.deleted on permanent delete", async () => {
    const owner = await createSession();
    const endpoint = await createEndpoint(owner.headers);
    const video = await insertVideo(owner.orgId);

    await api.v1.videos({ id: video.id }).permanent.delete(undefined, { headers: owner.headers });

    const deliveries = await deliveriesOf(endpoint.id);
    expect(deliveries.map((d) => d.eventType)).toEqual(["video.deleted"]);
    expect(deliveries[0]?.payload).toMatchObject({ data: { id: video.id } });
  });
});

describe("upload events", () => {
  const ORIGIN = "https://customer.example";
  const jobs = dispatcherCronPlugin.store.cron;

  beforeAll(() => {
    // The schedules start with the import; the timeout job is run by hand.
    for (const job of Object.values(jobs)) job.stop();
  });
  beforeEach(async () => {
    await redis.del("upload-timeout:lock");
  });

  async function createUpload(headers: { cookie: string }) {
    const { data } = await api.v1.uploads.post(
      { corsOrigin: ORIGIN, video: { title: "From the browser", externalId: "rec_9" } },
      { headers },
    );
    if (!data) throw new Error("could not create an upload");
    return data;
  }

  /** A browser request to the upload URL, authorized by its token alone. */
  async function browser(url: string, path: string, method: string, body: unknown): Promise<Record<string, unknown>> {
    const response = await app.handle(
      new Request(`${url}${path}`, {
        method,
        headers: { origin: ORIGIN, "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
    expect(response.status).toBe(200);
    const parsed: unknown = await response.json();
    return typeof parsed === "object" && parsed !== null ? Object.fromEntries(Object.entries(parsed)) : {};
  }

  it("sends upload.created with the upload, never its URL or token", async () => {
    const owner = await createSession();
    const endpoint = await createEndpoint(owner.headers, { events: ["upload.created"] });

    const created = await createUpload(owner.headers);

    const deliveries = await deliveriesOf(endpoint.id);
    expect(deliveries.map((d) => d.eventType)).toEqual(["upload.created"]);
    expect(deliveries[0]?.payload).toMatchObject({
      type: "upload.created",
      data: { id: created.id, videoId: created.videoId, status: "waiting", corsOrigin: ORIGIN },
    });
    expect(JSON.stringify(deliveries[0]?.payload)).not.toContain(created.url.split("/").at(-1));
  });

  it("sends upload.completed when the browser completes the upload", async () => {
    const owner = await createSession();
    const endpoint = await createEndpoint(owner.headers, { events: ["upload.completed"] });
    const created = await createUpload(owner.headers);
    const { uploadId } = await browser(created.url, "/multipart/init", "POST", { contentType: "video/mp4" });

    await browser(created.url, "/multipart/complete", "POST", {
      uploadId,
      parts: [{ ETag: "etag-1", PartNumber: 1 }],
    });

    const deliveries = await deliveriesOf(endpoint.id);
    expect(deliveries.map((d) => d.eventType)).toEqual(["upload.completed"]);
    expect(deliveries[0]?.payload).toMatchObject({
      data: { id: created.id, videoId: created.videoId, status: "completed" },
    });
  });

  it("sends upload.cancelled when the upload is cancelled, and only once", async () => {
    const owner = await createSession();
    const endpoint = await createEndpoint(owner.headers, { events: ["upload.cancelled"] });
    const created = await createUpload(owner.headers);

    await api.v1.uploads({ id: created.id }).cancel.post({}, { headers: owner.headers });
    await api.v1.uploads({ id: created.id }).cancel.post({}, { headers: owner.headers });

    const deliveries = await deliveriesOf(endpoint.id);
    expect(deliveries.map((d) => d.eventType)).toEqual(["upload.cancelled"]);
    expect(deliveries[0]?.payload).toMatchObject({ data: { id: created.id, status: "cancelled" } });
  });

  it("sends upload.timed_out when the timeout job closes an expired upload", async () => {
    const owner = await createSession();
    const endpoint = await createEndpoint(owner.headers, { events: ["upload.timed_out"] });
    const created = await createUpload(owner.headers);
    await db
      .update(uploads)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(uploads.id, created.id));

    await jobs["upload-timeout"].trigger();

    const deliveries = await deliveriesOf(endpoint.id);
    expect(deliveries.map((d) => d.eventType)).toEqual(["upload.timed_out"]);
    expect(deliveries[0]?.payload).toMatchObject({ data: { id: created.id, status: "timed_out" } });
  });
});

describe("endpoint delivery health", () => {
  const HOUR_MS = 60 * 60 * 1000;

  async function record(
    endpointId: string,
    status: "pending" | "succeeded" | "failed",
    { attemptCount = 1, hoursAgo = 1 } = {},
  ) {
    await db.insert(webhookDeliveries).values({
      endpointId,
      eventId: `evt_${String(Math.random())}`,
      eventType: "video.ready",
      payload: {},
      status,
      attemptCount,
      createdAt: new Date(Date.now() - hoursAgo * HOUR_MS),
    });
  }

  it("lists the last 24 hours' success rate, what is retrying and the newest delivery", async () => {
    const owner = await createSession();
    const busy = await createEndpoint(owner.headers);
    const quiet = await createEndpoint(owner.headers);
    await record(busy.id, "succeeded", { hoursAgo: 3 });
    await record(busy.id, "succeeded", { hoursAgo: 2 });
    await record(busy.id, "succeeded", { hoursAgo: 2 });
    await record(busy.id, "failed", { hoursAgo: 2 });
    // Older than the window: not part of the rate.
    await record(busy.id, "failed", { hoursAgo: 30 });
    // Waiting for another attempt, and not yet tried at all.
    await record(busy.id, "pending", { attemptCount: 2, hoursAgo: 1 });
    await record(busy.id, "pending", { attemptCount: 0, hoursAgo: 4 });

    const { data } = await api.v1.webhooks.get({ headers: owner.headers });
    const byId = new Map(data?.webhooks.map((endpoint) => [endpoint.id, endpoint]));
    expect(byId.get(busy.id)).toMatchObject({ successRate24h: 0.75, retrying: 1 });
    const last = byId.get(busy.id)?.lastDeliveryAt;
    expect(Date.now() - new Date(last ?? 0).getTime()).toBeLessThan(1.5 * HOUR_MS);
    expect(byId.get(quiet.id)).toMatchObject({ successRate24h: null, retrying: 0, lastDeliveryAt: null });
  });
});
