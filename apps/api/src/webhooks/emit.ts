import { and, asc, eq, isNull, lt, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { organization } from "@vidcastx/database/schema/auth-schema";
import { webhookDeliveries, webhooks } from "@vidcastx/database/schema/webhook-schema";
import { generateId } from "@vidcastx/database/utils/id";
import { webhookDeliveryQueue } from "@vidcastx/queue";

import type { WebhookEvent, WebhookEventData, WebhookEventType } from "./events";
import { features } from "../lib/features";

/** Puts one delivery on the queue. Swappable so tests need no BullMQ. */
export type EnqueueDelivery = (deliveryId: string) => Promise<unknown>;

const enqueueOnBullMq: EnqueueDelivery = (deliveryId) =>
  // jobId = deliveryId: re-enqueueing the same delivery is a no-op.
  webhookDeliveryQueue.add("deliver", { deliveryId }, { jobId: deliveryId });

let enqueue: EnqueueDelivery = enqueueOnBullMq;

export function setWebhookEnqueuer(next: EnqueueDelivery): void {
  enqueue = next;
}

/** The database or an open transaction: whatever runs the inserts. */
export type Executor = Pick<typeof db, "select" | "insert">;

function buildEvent<T extends WebhookEventType>(type: T, data: WebhookEventData[T]): WebhookEvent<T> {
  return { id: generateId("evt"), type, createdAt: new Date().toISOString(), data };
}

/** One delivery to record: which endpoint gets which event envelope. */
interface DeliveryRow {
  endpointId: string;
  eventId: string;
  eventType: string;
  payload: unknown;
}

async function insertDeliveries(executor: Executor, rows: DeliveryRow[]): Promise<string[]> {
  if (rows.length === 0) return [];
  const inserted = await executor.insert(webhookDeliveries).values(rows).returning({ id: webhookDeliveries.id });
  return inserted.map((row) => row.id);
}

/**
 * Queue recorded deliveries. One that cannot be queued stays `pending`:
 * the relay (`relayPendingDeliveries`) queues it again, so no event is lost
 * to a Redis hiccup.
 */
export async function enqueueDeliveries(ids: string[]): Promise<void> {
  const results = await Promise.allSettled(ids.map(async (id) => enqueue(id)));
  const failures = results.filter((result) => result.status === "rejected");
  if (failures.length > 0) {
    console.error(
      `[webhooks] Could not queue ${String(failures.length)} delivery(ies); the relay will retry`,
      failures[0]?.reason,
    );
  }
}

/** Endpoints of the org that receive `type`: enabled, and subscribed to it, to a `prefix.*` above it, or to everything. */
async function subscribedEndpoints(executor: Executor, orgId: string, type: WebhookEventType): Promise<string[]> {
  const endpoints = await executor
    .select({ id: webhooks.id })
    .from(webhooks)
    .innerJoin(organization, eq(organization.id, webhooks.orgId))
    .where(
      and(
        eq(webhooks.orgId, orgId),
        // A soft-deleted organization is gone as far as its integrations are concerned.
        isNull(organization.deletedAt),
        eq(webhooks.enabled, true),
        sql`(cardinality(${webhooks.events}) = 0 OR EXISTS (
          SELECT 1 FROM unnest(${webhooks.events}) AS filter
          WHERE filter = ${type}
             OR (right(filter, 2) = '.*' AND starts_with(${type}, left(filter, -1)))
        ))`,
      ),
    );
  return endpoints.map((endpoint) => endpoint.id);
}

/**
 * Record the deliveries of an event without queueing them: pass the
 * transaction that makes the change, so the event commits with it or not
 * at all (AI-09). Queue the returned ids after the commit with
 * `enqueueDeliveries`; the relay picks up any the process did not.
 */
export async function stageEvent<T extends WebhookEventType>(
  executor: Executor,
  orgId: string,
  type: T,
  data: WebhookEventData[T],
): Promise<string[]> {
  // WEBHOOKS_ENABLED=false: endpoints may still be stored, but nothing is sent.
  if (!features.webhooks) return [];
  const event = buildEvent(type, data);
  const endpointIds = await subscribedEndpoints(executor, orgId, type);
  return insertDeliveries(
    executor,
    endpointIds.map((endpointId) => ({ endpointId, eventId: event.id, eventType: event.type, payload: event })),
  );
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
  const ids = await stageEvent(db, orgId, type, data);
  await enqueueDeliveries(ids);
  return ids;
}

/**
 * Send recorded deliveries again as new deliveries of the same events
 * (same event id, so receivers can dedupe), with a fresh set of attempts.
 */
export async function resendDeliveries(rows: DeliveryRow[]): Promise<string[]> {
  const ids = await insertDeliveries(db, rows);
  await enqueueDeliveries(ids);
  return ids;
}

/** A delivery left `pending` this long without an attempt has lost its queue job. */
const RELAY_GRACE_MS = 2 * 60 * 1000;

/**
 * Queue deliveries that were recorded but never queued: the process
 * stopped between the commit and the enqueue, or Redis refused. Queueing
 * is idempotent (job id = delivery id), so one still waiting is untouched.
 */
export async function relayPendingDeliveries(now: Date = new Date(), limit = 500): Promise<number> {
  const stranded = await db
    .select({ id: webhookDeliveries.id })
    .from(webhookDeliveries)
    .where(
      and(
        eq(webhookDeliveries.status, "pending"),
        eq(webhookDeliveries.attemptCount, 0),
        lt(webhookDeliveries.createdAt, new Date(now.getTime() - RELAY_GRACE_MS)),
      ),
    )
    .orderBy(asc(webhookDeliveries.createdAt))
    .limit(limit);
  await enqueueDeliveries(stranded.map((row) => row.id));
  return stranded.length;
}

/** Send a `webhook.test` event to one endpoint, whatever its filter or state. */
export async function sendTestEvent(endpointId: string): Promise<string> {
  const event = buildEvent("webhook.test", { message: "This is a test event from Vidcastx." });
  const [id] = await resendDeliveries([{ endpointId, eventId: event.id, eventType: event.type, payload: event }]);
  if (!id) throw new Error(`Test delivery for ${endpointId} was not created`);
  return id;
}
