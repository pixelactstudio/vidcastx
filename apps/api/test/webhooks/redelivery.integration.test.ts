import { setWebhookEnqueuer } from "@server/webhooks/emit";
import { webhookSettings } from "@server/webhooks/settings";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { eq, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { webhookDeliveries, webhooks } from "@vidcastx/database/schema/webhook-schema";
import { generateId } from "@vidcastx/database/utils/id";

import type { TestSession } from "../helpers/auth";
import { api, useTestApp } from "../helpers/app";
import { createSession } from "../helpers/auth";

useTestApp();

let enqueued: string[] = [];
beforeEach(() => {
  enqueued = [];
  setWebhookEnqueuer((deliveryId) => {
    enqueued.push(deliveryId);
    return Promise.resolve();
  });
  webhookSettings.allowPrivateUrls = false;
});
afterEach(() => {
  webhookSettings.allowPrivateUrls = false;
});

async function endpointOf(session: TestSession) {
  const [row] = await db
    .insert(webhooks)
    .values({ id: generateId("wh"), orgId: session.orgId, url: "https://93.184.216.34/hook", secret: "whsec_x" })
    .returning({ id: webhooks.id });
  if (!row) throw new Error("webhook fixture not inserted");
  return row.id;
}

async function failedDelivery(endpointId: string, createdAt = new Date()) {
  const eventId = generateId("evt");
  const [row] = await db
    .insert(webhookDeliveries)
    .values({
      endpointId,
      eventId,
      eventType: "video.ready",
      payload: { id: eventId, type: "video.ready", createdAt: createdAt.toISOString(), data: { id: "vid_x" } },
      status: "failed",
      attemptCount: 8,
      lastError: "Endpoint responded with HTTP 503",
      createdAt,
    })
    .returning({ id: webhookDeliveries.id, eventId: webhookDeliveries.eventId });
  if (!row) throw new Error("delivery fixture not inserted");
  return row;
}

describe("redelivering webhook events (AI-03)", () => {
  it("sends a failed delivery again as a new delivery of the same event", async () => {
    const owner = await createSession();
    const endpointId = await endpointOf(owner);
    const failed = await failedDelivery(endpointId);

    const { status, data } = await api.v1
      .webhooks({ id: endpointId })
      .deliveries({ deliveryId: failed.id })
      .retry.post({}, { headers: owner.headers });
    expect(status).toBe(200);
    const retriedId = data?.deliveryId ?? "";
    expect(retriedId).not.toBe(failed.id);
    expect(enqueued).toEqual([retriedId]);

    const [retried] = await db.select().from(webhookDeliveries).where(eq(webhookDeliveries.id, retriedId));
    expect(retried).toMatchObject({ eventId: failed.eventId, status: "pending", attemptCount: 0 });
  });

  it("resends every failed delivery since a time", async () => {
    const owner = await createSession();
    const endpointId = await endpointOf(owner);
    await failedDelivery(endpointId, new Date("2026-01-01T00:00:00Z"));
    await failedDelivery(endpointId, new Date("2026-03-01T00:00:00Z"));
    await failedDelivery(endpointId, new Date("2026-03-02T00:00:00Z"));

    const { status, data } = await api.v1
      .webhooks({ id: endpointId })
      .deliveries["retry-failed"].post({ since: "2026-02-01T00:00:00Z" }, { headers: owner.headers });
    expect(status).toBe(200);
    expect(data?.queued).toBe(2);
    expect(enqueued).toHaveLength(2);
  });

  it("counts the events that never arrived, and resends them all without a time", async () => {
    const owner = await createSession();
    const endpointId = await endpointOf(owner);
    await failedDelivery(endpointId, new Date("2026-01-01T00:00:00Z"));
    const arrived = await failedDelivery(endpointId);
    await db
      .insert(webhookDeliveries)
      .values({ endpointId, eventId: arrived.eventId, eventType: "video.ready", payload: {}, status: "succeeded" });
    const endpoint = api.v1.webhooks({ id: endpointId });

    expect((await endpoint.get({ headers: owner.headers })).data).toMatchObject({
      failedEvents: 1,
      maxAttempts: 31,
      turnsOffAfterDays: webhookSettings.autoDisableDays,
      deliveryLogDays: 30,
    });
    const { data } = await endpoint.deliveries["retry-failed"].post(undefined, { headers: owner.headers });
    expect(data?.queued).toBe(1);
    expect((await endpoint.get({ headers: owner.headers })).data).toMatchObject({ failedEvents: 0 });
  });

  it("does not resend another organization's delivery", async () => {
    const owner = await createSession();
    const stranger = await createSession();
    const endpointId = await endpointOf(owner);
    const failed = await failedDelivery(endpointId);

    const { status } = await api.v1
      .webhooks({ id: endpointId })
      .deliveries({ deliveryId: failed.id })
      .retry.post({}, { headers: stranger.headers });
    expect(status).toBe(404);
    expect(enqueued).toEqual([]);
  });
});

describe("the delivery log (AI-15)", () => {
  it("filters by status, event type and time, and pages with nextCursor", async () => {
    const owner = await createSession();
    const endpointId = await endpointOf(owner);
    const old = await failedDelivery(endpointId, new Date("2026-01-01T00:00:00Z"));
    const recent = await Promise.all([1, 2, 3].map(async () => failedDelivery(endpointId)));
    await db.insert(webhookDeliveries).values({
      endpointId,
      eventId: generateId("evt"),
      eventType: "webhook.test",
      payload: {},
      status: "succeeded",
    });
    const log = api.v1.webhooks({ id: endpointId }).deliveries;

    const failed = await log.get({ query: { status: "failed" }, headers: owner.headers });
    expect(failed.data?.deliveries).toHaveLength(4);
    const tests = await log.get({ query: { eventType: "webhook.test" }, headers: owner.headers });
    expect(tests.data?.deliveries.map((d) => d.status)).toEqual(["succeeded"]);
    const since = await log.get({
      query: { status: "failed", since: "2026-06-01T00:00:00Z" },
      headers: owner.headers,
    });
    expect(since.data?.deliveries.map((d) => d.id).toSorted()).toEqual(recent.map((d) => d.id).toSorted());

    const seen: string[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 5; page++) {
      const { data } = await log.get({ query: { limit: 2, ...(cursor ? { cursor } : {}) }, headers: owner.headers });
      seen.push(...(data?.deliveries.map((d) => d.id) ?? []));
      cursor = data?.nextCursor ?? undefined;
      if (!cursor) break;
    }
    expect(seen).toHaveLength(5);
    expect(new Set(seen).size).toBe(5);
    expect(seen.at(-1)).toBe(old.id);
  });

  it("pages through deliveries created within the same millisecond", async () => {
    const owner = await createSession();
    const endpointId = await endpointOf(owner);
    const ids: string[] = [];
    for (const micros of ["100", "200", "300"]) {
      const row = await failedDelivery(endpointId);
      await db
        .update(webhookDeliveries)
        .set({ createdAt: sql`${`2026-12-01 10:00:00.000${micros}`}::timestamp` })
        .where(eq(webhookDeliveries.id, row.id));
      ids.unshift(row.id);
    }
    const log = api.v1.webhooks({ id: endpointId }).deliveries;
    const seen: string[] = [];
    let cursor: string | null | undefined;
    do {
      const { data } = await log.get({ query: { limit: 1, ...(cursor ? { cursor } : {}) }, headers: owner.headers });
      seen.push(...(data?.deliveries.map((d) => d.id) ?? []));
      cursor = data?.nextCursor;
    } while (cursor && seen.length < 5);
    expect(seen).toEqual(ids);
  });

  it("returns one delivery by id", async () => {
    const owner = await createSession();
    const endpointId = await endpointOf(owner);
    const failed = await failedDelivery(endpointId);

    const { status, data } = await api.v1
      .webhooks({ id: endpointId })
      .deliveries({ deliveryId: failed.id })
      .get({ headers: owner.headers });

    expect(status).toBe(200);
    expect(data).toMatchObject({ id: failed.id, status: "failed", lastError: "Endpoint responded with HTTP 503" });
  });
});
