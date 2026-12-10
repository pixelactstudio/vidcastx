import { and, eq, inArray, isNull, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { organization } from "@vidcastx/database/schema/auth-schema";
import { webhookDeliveries, webhooks } from "@vidcastx/database/schema/webhook-schema";
import { generateId } from "@vidcastx/database/utils/id";
import { webhookDeliveryQueue } from "@vidcastx/queue";

import { features } from "../lib/features";
import type { WebhookEvent, WebhookEventData, WebhookEventType } from "./events";

/** Puts one delivery on the queue. Swappable so tests need no BullMQ. */
export type EnqueueDelivery = (deliveryId: string) => Promise<unknown>;

const enqueueOnBullMq: EnqueueDelivery = (deliveryId) =>
  // jobId = deliveryId: re-enqueueing the same delivery is a no-op.
  webhookDeliveryQueue.add("deliver", { deliveryId }, { jobId: deliveryId });

let enqueue: EnqueueDelivery = enqueueOnBullMq;

export function setWebhookEnqueuer(next: EnqueueDelivery): void {
  enqueue = next;
}

function buildEvent<T extends WebhookEventType>(type: T, data: WebhookEventData[T]): WebhookEvent<T> {
  return { id: generateId("evt"), type, createdAt: new Date().toISOString(), data };
}

/**
 * Record one delivery per endpoint and queue them. A delivery that cannot
 * be queued is marked failed so the log tells the truth.
 */
async function queueDeliveries(endpointIds: string[], event: WebhookEvent): Promise<string[]> {
  if (endpointIds.length === 0) return [];
  const rows = await db
    .insert(webhookDeliveries)
    .values(endpointIds.map((endpointId) => ({ endpointId, eventId: event.id, eventType: event.type, payload: event })))
    .returning({ id: webhookDeliveries.id });

  const ids = rows.map((row) => row.id);
  const results = await Promise.allSettled(ids.map(async (id) => enqueue(id)));
  const unqueued = ids.filter((_, index) => results[index]?.status === "rejected");
  if (unqueued.length > 0) {
    console.error(
      `[webhooks] Could not queue ${String(unqueued.length)} delivery(ies) of ${event.id}`,
      results.find((r) => r.status === "rejected"),
    );
    await db
      .update(webhookDeliveries)
      .set({ status: "failed", lastError: "Could not be queued" })
      .where(inArray(webhookDeliveries.id, unqueued));
  }
  return ids;
}

/**
 * The single entry point for events: fan `type` out to every enabled
 * endpoint of the org that subscribes to it (an empty filter means all).
 * Returns the delivery ids.
 */
export async function emitEvent<T extends WebhookEventType>(
  orgId: string,
  type: T,
  data: WebhookEventData[T],
): Promise<string[]> {
  // WEBHOOKS_ENABLED=false: endpoints may still be stored, but nothing is sent.
  if (!features.webhooks) return [];
  const endpoints = await db
    .select({ id: webhooks.id })
    .from(webhooks)
    .innerJoin(organization, eq(organization.id, webhooks.orgId))
    .where(
      and(
        eq(webhooks.orgId, orgId),
        // A soft-deleted organization is gone as far as its integrations are concerned.
        isNull(organization.deletedAt),
        eq(webhooks.enabled, true),
        sql`(cardinality(${webhooks.events}) = 0 OR ${type} = ANY(${webhooks.events}))`,
      ),
    );
  return queueDeliveries(
    endpoints.map((e) => e.id),
    buildEvent(type, data),
  );
}

/** Send a `webhook.test` event to one endpoint, whatever its filter or state. */
export async function sendTestEvent(endpointId: string): Promise<string> {
  const event = buildEvent("webhook.test", { message: "This is a test event from Vidcastx." });
  const [id] = await queueDeliveries([endpointId], event);
  if (!id) throw new Error(`Test delivery for ${endpointId} was not created`);
  return id;
}
