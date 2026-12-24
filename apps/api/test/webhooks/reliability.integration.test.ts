import type { MailSender } from "@vidcastx/auth/email";
import type { FetchServer } from "@vidcastx/testing/http-server";
import { saveCaptionTrack, deleteCaptionTrack } from "@server/captions/store";
import { emitVideoEvent } from "@server/modules/v1/videos/events";
import { presentVideo } from "@server/modules/v1/videos/presenter";
import { attemptDelivery } from "@server/webhooks/deliver";
import { emitEvent, relayPendingDeliveries, sendTestEvent, setWebhookEnqueuer } from "@server/webhooks/emit";
import { recordEndpointFailure, setWebhookHealthMailer } from "@server/webhooks/health";
import { openSecret, sealPlainSecrets } from "@server/webhooks/secret-store";
import { webhookSettings } from "@server/webhooks/settings";
import { verifyWebhookSignature } from "@server/webhooks/signature";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { and, eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { member, user } from "@vidcastx/database/schema/auth-schema";
import { webhookDeliveries, webhooks } from "@vidcastx/database/schema/webhook-schema";
import { generateId } from "@vidcastx/database/utils/id";
import { redis } from "@vidcastx/redis";
import { daysAgo, insertAsset, insertFolder, insertVideo } from "@vidcastx/testing/fixtures";
import { startFetchServer } from "@vidcastx/testing/http-server";

import { api, useTestApp } from "../helpers/app";
import { createOrganization, createSession } from "../helpers/auth";

useTestApp();

const SECRET = "whsec_reliability";
const KEY = "a".repeat(64);

interface Received {
  body: string;
  headers: Headers;
}

let server: FetchServer;
let received: Received[] = [];
let respond: () => Response = () => new Response("ok");
let enqueued: string[] = [];
let mail: { to: string; subject: string }[] = [];
let mailedText = "";

const mailer: MailSender = {
  send: (message) => {
    mail.push({ to: message.to, subject: message.subject });
    mailedText = message.text;
    return Promise.resolve();
  },
};

beforeAll(async () => {
  server = await startFetchServer(async (request) => {
    received.push({ body: await request.text(), headers: request.headers });
    return respond();
  });
});
afterAll(async () => {
  await server.close();
});
beforeEach(() => {
  received = [];
  enqueued = [];
  mail = [];
  mailedText = "";
  respond = () => new Response("ok");
  webhookSettings.allowPrivateUrls = true;
  setWebhookEnqueuer((id) => {
    enqueued.push(id);
    return Promise.resolve();
  });
  setWebhookHealthMailer(mailer);
});
afterEach(() => {
  webhookSettings.allowPrivateUrls = false;
  webhookSettings.maxEndpointsPerOrg = 20;
  webhookSettings.encryptionKey = undefined;
  webhookSettings.autoDisableDays = 5;
});

const hookUrl = () => `http://127.0.0.1:${String(server.port)}/hook`;

async function insertEndpoint(overrides: Partial<typeof webhooks.$inferInsert> = {}) {
  const orgId = overrides.orgId ?? (await createOrganization());
  const [row] = await db
    .insert(webhooks)
    .values({ id: generateId("wh"), orgId, url: hookUrl(), secret: SECRET, ...overrides })
    .returning();
  if (!row) throw new Error("failed to insert webhook fixture");
  return row;
}

async function endpointRow(id: string) {
  const [row] = await db.select().from(webhooks).where(eq(webhooks.id, id));
  if (!row) throw new Error(`endpoint ${id} not found`);
  return row;
}

describe("delivery headers and the response log (AI-33)", () => {
  it("sends the event id, delivery id and attempt, and keeps the start of the response", async () => {
    respond = () => new Response("x".repeat(5000), { status: 422 });
    const endpoint = await insertEndpoint();
    const deliveryId = await sendTestEvent(endpoint.id);

    await attemptDelivery(deliveryId, { attempt: 3, maxAttempts: 8 });

    const [request] = received;
    const [row] = await db.select().from(webhookDeliveries).where(eq(webhookDeliveries.id, deliveryId));
    expect(request?.headers.get("vidcastx-event-id")).toBe(row?.eventId);
    expect(request?.headers.get("vidcastx-delivery-id")).toBe(deliveryId);
    expect(request?.headers.get("vidcastx-attempt")).toBe("3");
    expect(row?.lastResponseBody).toHaveLength(1024);
  });

  it("delivers to `prefix.*` subscribers", async () => {
    const orgId = await createOrganization();
    const videoWide = await insertEndpoint({ orgId, events: ["video.*"] });
    const aiOnly = await insertEndpoint({ orgId, events: ["video.ai.*"] });
    const uploads = await insertEndpoint({ orgId, events: ["upload.*"] });

    await emitEvent(orgId, "webhook.test", { message: "not a video event" });
    const ids = await emitEvent(orgId, "video.ai.failed", await presentVideo(await insertVideo(orgId)));
    const targets = await db
      .select({ endpointId: webhookDeliveries.endpointId })
      .from(webhookDeliveries)
      .where(eq(webhookDeliveries.eventType, "video.ai.failed"));
    expect(ids).toHaveLength(2);
    expect(targets.map((t) => t.endpointId).toSorted()).toEqual([videoWide.id, aiOnly.id].toSorted());
    expect(targets.map((t) => t.endpointId)).not.toContain(uploads.id);
  });
});

describe("secret rotation with an overlap window (AI-13)", () => {
  it("signs with both secrets until the old one expires", async () => {
    const owner = await createSession();
    const created = await api.v1.webhooks.post({ url: hookUrl() }, { headers: owner.headers });
    const id = created.data?.id ?? "";
    const oldSecret = created.data?.secret ?? "";

    const { data } = await api.v1
      .webhooks({ id })
      ["rotate-secret"].post({ expiresInSeconds: 3600 }, { headers: owner.headers });
    const newSecret = data?.secret ?? "";
    const detail = await api.v1.webhooks({ id }).get({ headers: owner.headers });
    expect(data?.previousSecretExpiresAt).not.toBeNull();
    expect(detail.data?.previousSecretExpiresAt).toEqual(data?.previousSecretExpiresAt);

    const deliveryId = await sendTestEvent(id);
    await attemptDelivery(deliveryId, { attempt: 1, maxAttempts: 8 });
    const [request] = received;
    const header = request?.headers.get("vidcastx-signature") ?? "";
    expect(header.match(/v1=/g)).toHaveLength(2);
    for (const secret of [oldSecret, newSecret]) {
      expect(verifyWebhookSignature({ secret, body: request?.body ?? "", header })).toBe(true);
    }
  });

  it("retires the old secret at once by default", async () => {
    const owner = await createSession();
    const created = await api.v1.webhooks.post({ url: hookUrl() }, { headers: owner.headers });
    const id = created.data?.id ?? "";
    await api.v1.webhooks({ id })["rotate-secret"].post(undefined, { headers: owner.headers });

    const deliveryId = await sendTestEvent(id);
    await attemptDelivery(deliveryId, { attempt: 1, maxAttempts: 8 });
    const header = received[0]?.headers.get("vidcastx-signature") ?? "";
    expect(header.match(/v1=/g)).toHaveLength(1);
    expect(verifyWebhookSignature({ secret: created.data?.secret ?? "", body: received[0]?.body ?? "", header })).toBe(
      false,
    );
  });
});

describe("endpoints per organization (AI-11)", () => {
  it("refuses an endpoint beyond the limit with 409", async () => {
    webhookSettings.maxEndpointsPerOrg = 2;
    const owner = await createSession();
    for (let index = 0; index < 2; index++) {
      expect((await api.v1.webhooks.post({ url: hookUrl() }, { headers: owner.headers })).status).toBe(200);
    }
    const { status } = await api.v1.webhooks.post({ url: hookUrl() }, { headers: owner.headers });
    expect(status).toBe(409);
  });
});

/** A new owner of the organization; returns their email. */
async function ownerOf(orgId: string) {
  const userId = generateId("usr");
  await db.insert(user).values({ id: userId, name: "Owner", email: `${userId}@example.com`, emailVerified: true });
  await db
    .insert(member)
    .values({ id: generateId("mem"), organizationId: orgId, userId, role: "owner", createdAt: new Date() });
  return `${userId}@example.com`;
}

describe("endpoint health (AI-10)", () => {
  it("emails the owners when an endpoint starts failing and resets on success", async () => {
    const orgId = await createOrganization();
    const email = await ownerOf(orgId);
    const endpoint = await insertEndpoint({ orgId });

    await recordEndpointFailure(endpoint.id);
    await recordEndpointFailure(endpoint.id);
    expect(mail).toEqual([{ to: email, subject: "A webhook endpoint is failing" }]);
    expect(mailedText).toContain(`/developers/webhooks/${endpoint.id}`);
    expect(await endpointRow(endpoint.id)).toMatchObject({ consecutiveFailures: 2, enabled: true });

    const deliveryId = await sendTestEvent(endpoint.id);
    await attemptDelivery(deliveryId, { attempt: 1, maxAttempts: 8 });
    expect(await endpointRow(endpoint.id)).toMatchObject({ consecutiveFailures: 0, failingSince: null });
  });

  it("turns an endpoint off after it failed for the configured days", async () => {
    const orgId = await createOrganization();
    await ownerOf(orgId);
    const endpoint = await insertEndpoint({ orgId, failingSince: daysAgo(6), consecutiveFailures: 40 });

    await recordEndpointFailure(endpoint.id);

    const row = await endpointRow(endpoint.id);
    expect(row.enabled).toBe(false);
    expect(row.disabledReason).toContain("5 days");
    expect(mail.map((m) => m.subject)).toEqual(["A webhook endpoint was turned off"]);
  });

  it("clears the health record when the endpoint is turned back on", async () => {
    const owner = await createSession();
    const endpoint = await insertEndpoint({
      orgId: owner.orgId,
      enabled: false,
      failingSince: daysAgo(6),
      disabledReason: "Turned off after 5 days of failing deliveries",
    });

    const { data } = await api.v1.webhooks({ id: endpoint.id }).patch({ enabled: true }, { headers: owner.headers });
    expect(data).toMatchObject({ enabled: true, failingSince: null, disabledReason: null, consecutiveFailures: 0 });
  });

  it("keeps the health record of an endpoint that was already on", async () => {
    const owner = await createSession();
    const failingSince = daysAgo(4);
    const endpoint = await insertEndpoint({ orgId: owner.orgId, failingSince, consecutiveFailures: 12 });

    const { data } = await api.v1
      .webhooks({ id: endpoint.id })
      .patch({ enabled: true, description: "Orders" }, { headers: owner.headers });

    expect(data).toMatchObject({ description: "Orders", failingSince, consecutiveFailures: 12 });
  });
});

describe("the delivery relay (AI-09)", () => {
  it("queues deliveries that were recorded but never queued", async () => {
    const endpoint = await insertEndpoint();
    setWebhookEnqueuer(() => Promise.reject(new Error("Redis is down")));
    const deliveryId = await sendTestEvent(endpoint.id);
    const [row] = await db.select().from(webhookDeliveries).where(eq(webhookDeliveries.id, deliveryId));
    expect(row?.status).toBe("pending");

    setWebhookEnqueuer((id) => {
      enqueued.push(id);
      return Promise.resolve();
    });
    expect(await relayPendingDeliveries(new Date())).toBe(0);
    await relayPendingDeliveries(new Date(Date.now() + 5 * 60 * 1000));
    expect(enqueued).toContain(deliveryId);
  });
});

describe("signing secrets at rest (DATA-11)", () => {
  it("encrypts new secrets and existing plain ones, and still signs with them", async () => {
    webhookSettings.encryptionKey = KEY;
    const owner = await createSession();
    const created = await api.v1.webhooks.post({ url: hookUrl() }, { headers: owner.headers });
    const id = created.data?.id ?? "";
    expect((await endpointRow(id)).secret).toMatch(/^v1\./);

    const plain = await insertEndpoint();
    expect(await sealPlainSecrets()).toBeGreaterThanOrEqual(1);
    const sealed = await endpointRow(plain.id);
    expect(sealed.secret).toMatch(/^v1\./);
    expect(openSecret(sealed.secret, plain.id)).toBe(SECRET);

    const deliveryId = await sendTestEvent(id);
    await attemptDelivery(deliveryId, { attempt: 1, maxAttempts: 8 });
    const header = received[0]?.headers.get("vidcastx-signature") ?? "";
    expect(verifyWebhookSignature({ secret: created.data?.secret ?? "", body: received[0]?.body ?? "", header })).toBe(
      true,
    );
  });
});

describe("deliveries per endpoint (AI-12)", () => {
  it("holds a delivery back while the endpoint has as many in flight as allowed", async () => {
    const endpoint = await insertEndpoint();
    const deliveryId = await sendTestEvent(endpoint.id);
    const key = `webhooks:inflight:${endpoint.id}`;
    await redis.set(key, String(webhookSettings.endpointConcurrency));

    expect(await attemptDelivery(deliveryId, { attempt: 1, maxAttempts: 8 })).toBe("busy");
    expect(received).toHaveLength(0);
    const [held] = await db.select().from(webhookDeliveries).where(eq(webhookDeliveries.id, deliveryId));
    expect(held?.attemptCount).toBe(0);
    expect(await redis.get(key)).toBe(String(webhookSettings.endpointConcurrency));

    await redis.del(key);
    expect(await attemptDelivery(deliveryId, { attempt: 1, maxAttempts: 8 })).toBe("succeeded");
    expect(await redis.get(key)).toBe("0");
  });
});

/** The payloads of every delivery of `type` in the organization. */
async function payloadsOf(orgId: string, type: string) {
  const rows = await db
    .select({ payload: webhookDeliveries.payload })
    .from(webhookDeliveries)
    .innerJoin(webhooks, eq(webhooks.id, webhookDeliveries.endpointId))
    .where(and(eq(webhooks.orgId, orgId), eq(webhookDeliveries.eventType, type)));
  return rows.map((row) => row.payload);
}

describe("video payloads that outlive retries (AI-28)", () => {
  it("links the poster and preview through the playback routes, not presigned URLs", async () => {
    const endpoint = await insertEndpoint();
    const video = await insertVideo(endpoint.orgId, { status: "ready" });
    await insertAsset(video.id, "thumbnail", `thumbnails/${endpoint.orgId}/${video.id}.jpg`);
    await insertAsset(video.id, "preview_gif", `previews/${endpoint.orgId}/${video.id}.webm`);

    await emitVideoEvent("video.ready", video.id);

    const [payload] = await payloadsOf(endpoint.orgId, "video.ready");
    const text = JSON.stringify(payload);
    expect(text).toContain(`/api/v1/playback/${video.playbackId}/`);
    expect(text).not.toMatch(/X-Amz-Signature/i);
  });
});

describe("events added to the catalogue (AI-14)", () => {
  it("sends video.restored when a video leaves the trash", async () => {
    const session = await createSession();
    await insertEndpoint({ orgId: session.orgId });
    const video = await insertVideo(session.orgId, { status: "ready", deletedAt: daysAgo(1) });

    const { status } = await api.v1.videos({ id: video.id }).restore.post(undefined, { headers: session.headers });

    expect(status).toBe(200);
    expect(await payloadsOf(session.orgId, "video.restored")).toHaveLength(1);
  });

  it("sends video.captions.deleted with the track that went", async () => {
    const endpoint = await insertEndpoint();
    const video = await insertVideo(endpoint.orgId, { status: "ready" });
    await saveCaptionTrack({
      orgId: endpoint.orgId,
      videoId: video.id,
      language: "fr",
      source: "uploaded",
      vtt: "WEBVTT\n\n00:00.000 --> 00:01.000\nBonjour\n",
    });

    expect(await deleteCaptionTrack(video.id, "fr")).toBe(true);

    const [payload] = await payloadsOf(endpoint.orgId, "video.captions.deleted");
    expect(payload).toMatchObject({
      type: "video.captions.deleted",
      data: { video: { id: video.id }, track: { language: "fr", source: "uploaded" } },
    });
  });

  it("sends video.updated for every video a folder delete moves up to its parent", async () => {
    const session = await createSession();
    await insertEndpoint({ orgId: session.orgId });
    const parent = await insertFolder(session.orgId, { name: "Parent" });
    const child = await insertFolder(session.orgId, { name: "Child", parentId: parent.id });
    const top = await insertVideo(session.orgId, { folderId: parent.id });
    const nested = await insertVideo(session.orgId, { folderId: child.id });
    await insertVideo(session.orgId);

    const { status } = await api.v1
      .folders({ id: parent.id })
      .delete(undefined, { query: { moveContents: true }, headers: session.headers });

    expect(status).toBe(200);
    // The subfolder moves with its videos, so only the parent's own video changes folder.
    const updated = await payloadsOf(session.orgId, "video.updated");
    const ids = updated.map((payload) => JSON.stringify(payload));
    expect(updated).toHaveLength(1);
    expect(ids.some((text) => text.includes(top.id))).toBe(true);
    expect(ids.some((text) => text.includes(nested.id))).toBe(false);
  });
});
