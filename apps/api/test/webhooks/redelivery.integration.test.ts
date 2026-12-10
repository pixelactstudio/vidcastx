import { setWebhookEnqueuer } from "@server/webhooks/emit";
import { webhookSettings } from "@server/webhooks/settings";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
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
      .deliveries["retry-failed"].post({ since: new Date("2026-02-01T00:00:00Z") }, { headers: owner.headers });
    expect(status).toBe(200);
    expect(data?.queued).toBe(2);
    expect(enqueued).toHaveLength(2);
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
