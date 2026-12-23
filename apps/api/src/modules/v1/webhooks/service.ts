import { randomBytes } from "node:crypto";
import type { WebhookDeliveryStatus } from "@vidcastx/database/schema/webhook-schema";
import { resendDeliveries } from "@server/webhooks/emit";
import { SUBSCRIBABLE_EVENT_TYPES } from "@server/webhooks/events";
import { sealSecret } from "@server/webhooks/secret-store";
import { webhookSettings } from "@server/webhooks/settings";
import { checkWebhookUrl } from "@server/webhooks/url-guard";

import { and, count, desc, eq, gt, gte, inArray, max, ne, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { webhookDeliveries, webhooks } from "@vidcastx/database/schema/webhook-schema";
import { generateId } from "@vidcastx/database/utils/id";
import { WEBHOOK_MAX_ATTEMPTS, webhookFinalAttemptAt } from "@vidcastx/queue/webhooks";

import { decodeListCursor, encodeListCursor } from "../videos/list-cursor";
import { deliverySubject } from "./subject";

const publicColumns = {
  id: webhooks.id,
  url: webhooks.url,
  description: webhooks.description,
  enabled: webhooks.enabled,
  events: webhooks.events,
  consecutiveFailures: webhooks.consecutiveFailures,
  failingSince: webhooks.failingSince,
  disabledReason: webhooks.disabledReason,
  createdAt: webhooks.createdAt,
  updatedAt: webhooks.updatedAt,
};

const deliveryColumns = {
  id: webhookDeliveries.id,
  eventId: webhookDeliveries.eventId,
  eventType: webhookDeliveries.eventType,
  status: webhookDeliveries.status,
  attemptCount: webhookDeliveries.attemptCount,
  lastResponseCode: webhookDeliveries.lastResponseCode,
  lastResponseBody: webhookDeliveries.lastResponseBody,
  lastError: webhookDeliveries.lastError,
  nextAttemptAt: webhookDeliveries.nextAttemptAt,
  deliveredAt: webhookDeliveries.deliveredAt,
  createdAt: webhookDeliveries.createdAt,
  durationMs: webhookDeliveries.durationMs,
  payload: webhookDeliveries.payload,
};

type DeliveryRow = Pick<typeof webhookDeliveries.$inferSelect, keyof typeof deliveryColumns>;

/** A delivery with what the dashboard shows beside it: what its event is about, and its last attempt. */
function presentDelivery(row: DeliveryRow) {
  return {
    ...row,
    subject: deliverySubject(row.eventType, row.payload),
    finalAttemptAt:
      row.status === "pending" ? webhookFinalAttemptAt(row.nextAttemptAt ?? row.createdAt, row.attemptCount) : null,
  };
}

function generateSecret(): string {
  return `whsec_${randomBytes(24).toString("base64url")}`;
}

interface EndpointInput {
  url: string;
  description?: string | null;
  enabled?: boolean;
  events?: string[];
}

interface Failure {
  ok: false;
  /** 400: the input is wrong; 409: the organization has as many endpoints as it may. */
  code: 400 | 409;
  error: string;
}

async function guardUrl(url: string): Promise<Failure | null> {
  const check = await checkWebhookUrl(url, { allowPrivate: webhookSettings.allowPrivateUrls });
  return check.ok ? null : { ok: false, code: 400, error: check.error };
}

/** A `prefix.*` filter must cover at least one event, or it would silently receive nothing. */
function guardEvents(events: string[] | undefined): Failure | null {
  const unknown = (events ?? []).find(
    (filter) => filter.endsWith(".*") && !SUBSCRIBABLE_EVENT_TYPES.some((type) => type.startsWith(filter.slice(0, -1))),
  );
  return unknown ? { ok: false, code: 400, error: `No event matches ${unknown}` } : null;
}

const byOrg = (orgId: string, id: string) => and(eq(webhooks.id, id), eq(webhooks.orgId, orgId));

export interface DeliveryFilter {
  limit: number;
  status?: WebhookDeliveryStatus;
  eventType?: string;
  since?: Date;
  cursor?: string;
}

/** The window of an endpoint's success rate. */
const HEALTH_WINDOW_MS = 24 * 60 * 60 * 1000;

/** What an endpoint with no deliveries shows. */
const NO_DELIVERIES = { successRate24h: null, retrying: 0, lastDeliveryAt: null };

/** Delivery health of several endpoints, from one grouped query over their delivery logs. */
async function deliveryStats(endpointIds: string[]) {
  const recent = gte(webhookDeliveries.createdAt, new Date(Date.now() - HEALTH_WINDOW_MS));
  const succeeded = and(eq(webhookDeliveries.status, "succeeded"), recent);
  const settled = and(inArray(webhookDeliveries.status, ["succeeded", "failed"]), recent);
  // Pending with an attempt behind it: it failed and is waiting to be sent again.
  const retrying = and(eq(webhookDeliveries.status, "pending"), gt(webhookDeliveries.attemptCount, 0));
  const rows = await db
    .select({
      endpointId: webhookDeliveries.endpointId,
      succeeded: sql<number>`count(*) filter (where ${succeeded})`.mapWith(Number),
      settled: sql<number>`count(*) filter (where ${settled})`.mapWith(Number),
      retrying: sql<number>`count(*) filter (where ${retrying})`.mapWith(Number),
      lastDeliveryAt: max(webhookDeliveries.createdAt),
    })
    .from(webhookDeliveries)
    .where(inArray(webhookDeliveries.endpointId, endpointIds))
    .groupBy(webhookDeliveries.endpointId);
  return new Map(
    rows.map((row) => [
      row.endpointId,
      {
        successRate24h: row.settled === 0 ? null : row.succeeded / row.settled,
        retrying: row.retrying,
        lastDeliveryAt: row.lastDeliveryAt,
      },
    ]),
  );
}

/**
 * The failed deliveries of an endpoint whose event never arrived: neither delivered nor being
 * delivered again. As `failed_delivery`, since `since` when given.
 */
function undelivered(endpointId: string, since: Date | undefined) {
  return sql`
    FROM ${webhookDeliveries} AS failed_delivery
    WHERE failed_delivery.endpoint_id = ${endpointId}
      AND failed_delivery.status = 'failed'
      ${since ? sql`AND failed_delivery.created_at >= ${since.toISOString()}::timestamp` : sql``}
      AND NOT EXISTS (
        SELECT 1 FROM ${webhookDeliveries} AS later
        WHERE later.endpoint_id = ${endpointId}
          AND later.event_id = failed_delivery.event_id
          AND later.status <> 'failed'
      )`;
}

/** The last attempt of an endpoint that did not get a 2xx, while its delivery has not succeeded since. */
async function lastFailure(endpointId: string) {
  const [row] = await db
    .select({
      at: webhookDeliveries.updatedAt,
      responseCode: webhookDeliveries.lastResponseCode,
      error: webhookDeliveries.lastError,
    })
    .from(webhookDeliveries)
    .where(
      and(
        eq(webhookDeliveries.endpointId, endpointId),
        ne(webhookDeliveries.status, "succeeded"),
        gt(webhookDeliveries.attemptCount, 0),
      ),
    )
    .orderBy(desc(webhookDeliveries.updatedAt))
    .limit(1);
  return row ?? null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** When a failing endpoint is turned off if nothing changes (see `recordEndpointFailure`). */
function turnsOffAt(endpoint: { enabled: boolean; failingSince: Date | null }): Date | null {
  const days = webhookSettings.autoDisableDays;
  if (!endpoint.enabled || endpoint.failingSince === null || days === 0) return null;
  return new Date(endpoint.failingSince.getTime() + days * DAY_MS);
}

/** Most failed deliveries one `retry-failed` call resends. */
const MAX_BULK_RETRY = 1000;

export const WebhookService = {
  async create(orgId: string, input: EndpointInput) {
    const rejected = (await guardUrl(input.url)) ?? guardEvents(input.events);
    if (rejected) return rejected;

    // Each endpoint multiplies every event: cap them per organization (AI-11).
    const [existing] = await db.select({ total: count() }).from(webhooks).where(eq(webhooks.orgId, orgId));
    if ((existing?.total ?? 0) >= webhookSettings.maxEndpointsPerOrg) {
      return {
        ok: false as const,
        code: 409 as const,
        error: `An organization can have at most ${String(webhookSettings.maxEndpointsPerOrg)} webhook endpoints`,
      };
    }

    const id = generateId("wh");
    const secret = generateSecret();
    const [endpoint] = await db
      .insert(webhooks)
      .values({
        id,
        orgId,
        url: input.url,
        description: input.description ?? null,
        enabled: input.enabled ?? true,
        events: input.events ?? [],
        secret: sealSecret(secret, id),
      })
      .returning(publicColumns);
    if (!endpoint) throw new Error("Insert of webhook returned no row");
    return { ok: true as const, endpoint: { ...endpoint, secret } };
  },

  async list(orgId: string) {
    const endpoints = await db
      .select(publicColumns)
      .from(webhooks)
      .where(eq(webhooks.orgId, orgId))
      .orderBy(desc(webhooks.createdAt));
    const stats = await deliveryStats(endpoints.map((endpoint) => endpoint.id));
    return endpoints.map((endpoint) => ({ ...endpoint, ...(stats.get(endpoint.id) ?? NO_DELIVERIES) }));
  },

  async get(orgId: string, id: string) {
    const [endpoint] = await db.select(publicColumns).from(webhooks).where(byOrg(orgId, id)).limit(1);
    return endpoint ?? null;
  },

  /** What the endpoint's own page adds: how its deliveries go, and what happens if they keep failing. */
  async health(endpoint: { id: string; enabled: boolean; failingSince: Date | null }) {
    const [stats, failed, failure, [secret]] = await Promise.all([
      deliveryStats([endpoint.id]),
      db.execute<{ count: number }>(
        sql`SELECT count(DISTINCT failed_delivery.event_id)::int AS count ${undelivered(endpoint.id, undefined)}`,
      ),
      lastFailure(endpoint.id),
      db
        .select({ expiresAt: webhooks.previousSecretExpiresAt })
        .from(webhooks)
        .where(and(eq(webhooks.id, endpoint.id), gt(webhooks.previousSecretExpiresAt, new Date()))),
    ]);
    return {
      ...(stats.get(endpoint.id) ?? NO_DELIVERIES),
      failedEvents: failed.rows[0]?.count ?? 0,
      lastFailure: failure,
      turnsOffAt: turnsOffAt(endpoint),
      turnsOffAfterDays: webhookSettings.autoDisableDays,
      deliveryLogDays: webhookSettings.deliveryLogDays,
      maxAttempts: WEBHOOK_MAX_ATTEMPTS,
      previousSecretExpiresAt: secret?.expiresAt ?? null,
    };
  },

  async update(orgId: string, id: string, patch: Partial<EndpointInput>) {
    const rejected = (patch.url === undefined ? null : await guardUrl(patch.url)) ?? guardEvents(patch.events);
    if (rejected) return rejected;
    // Turning an endpoint back on starts its health record afresh; one that was on keeps its own.
    const health = patch.enabled
      ? {
          consecutiveFailures: sql`CASE WHEN ${webhooks.enabled} THEN ${webhooks.consecutiveFailures} ELSE 0 END`,
          failingSince: sql`CASE WHEN ${webhooks.enabled} THEN ${webhooks.failingSince} END`,
          disabledReason: sql`CASE WHEN ${webhooks.enabled} THEN ${webhooks.disabledReason} END`,
        }
      : {};
    const [endpoint] = await db
      .update(webhooks)
      .set({ ...patch, ...health })
      .where(byOrg(orgId, id))
      .returning(publicColumns);
    return endpoint ? { ok: true as const, endpoint } : null;
  },

  /** Deletes the endpoint; its delivery log cascades. */
  async remove(orgId: string, id: string): Promise<boolean> {
    const deleted = await db.delete(webhooks).where(byOrg(orgId, id)).returning({ id: webhooks.id });
    return deleted.length > 0;
  },

  /**
   * Issue a new secret. With `overlapSeconds` the old one keeps signing
   * deliveries next to it for that long (AI-13); with 0 it stops at once.
   */
  async rotateSecret(orgId: string, id: string, overlapSeconds = 0) {
    const secret = generateSecret();
    const expiresAt = overlapSeconds > 0 ? new Date(Date.now() + overlapSeconds * 1000) : null;
    const updated = await db
      .update(webhooks)
      .set({
        secret: sealSecret(secret, id),
        previousSecret: expiresAt ? sql`${webhooks.secret}` : null,
        previousSecretExpiresAt: expiresAt,
      })
      .where(byOrg(orgId, id))
      .returning({ id: webhooks.id });
    return updated.length > 0 ? { secret, previousSecretExpiresAt: expiresAt } : null;
  },

  /** One page of the endpoint's delivery log, newest first, with the cursor of the next page (AI-15). */
  async listDeliveries(endpointId: string, filter: DeliveryFilter) {
    const after = filter.cursor ? decodeListCursor(filter.cursor, "whd") : null;
    const rows = await db
      // The cursor keeps the database's microseconds: a Date would round them off and skip rows.
      .select({ ...deliveryColumns, cursorAt: sql<string>`${webhookDeliveries.createdAt}::text` })
      .from(webhookDeliveries)
      .where(
        and(
          eq(webhookDeliveries.endpointId, endpointId),
          filter.status ? eq(webhookDeliveries.status, filter.status) : undefined,
          filter.eventType ? eq(webhookDeliveries.eventType, filter.eventType) : undefined,
          filter.since ? gte(webhookDeliveries.createdAt, filter.since) : undefined,
          after
            ? sql`(${webhookDeliveries.createdAt}, ${webhookDeliveries.id}) < (${after.at}::timestamp, ${after.id})`
            : undefined,
        ),
      )
      .orderBy(desc(webhookDeliveries.createdAt), desc(webhookDeliveries.id))
      .limit(filter.limit + 1);
    const page = rows.slice(0, filter.limit);
    const last = page.at(-1);
    return {
      deliveries: page.map(({ cursorAt: _cursorAt, ...row }) => presentDelivery(row)),
      nextCursor: rows.length > filter.limit && last ? encodeListCursor({ at: last.cursorAt, id: last.id }) : null,
      maxAttempts: WEBHOOK_MAX_ATTEMPTS,
    };
  },

  async getDelivery(endpointId: string, deliveryId: string) {
    const [delivery] = await db
      .select(deliveryColumns)
      .from(webhookDeliveries)
      .where(and(eq(webhookDeliveries.id, deliveryId), eq(webhookDeliveries.endpointId, endpointId)))
      .limit(1);
    return delivery ? presentDelivery(delivery) : null;
  },

  /** Send one recorded delivery's event again, as a new delivery. Null when there is no such delivery. */
  async redeliver(endpointId: string, deliveryId: string): Promise<string | null> {
    const [source] = await db
      .select({
        endpointId: webhookDeliveries.endpointId,
        eventId: webhookDeliveries.eventId,
        eventType: webhookDeliveries.eventType,
        payload: webhookDeliveries.payload,
      })
      .from(webhookDeliveries)
      .where(and(eq(webhookDeliveries.id, deliveryId), eq(webhookDeliveries.endpointId, endpointId)));
    if (!source) return null;
    const [id] = await resendDeliveries([source]);
    return id ?? null;
  },

  /**
   * Resend every event whose delivery to this endpoint failed (since
   * `since`, when given), unless it was delivered (or is being delivered) since.
   * Returns how many were queued.
   */
  async retryFailed(endpointId: string, since?: Date): Promise<number> {
    const failed = await db.execute<{ event_id: string; event_type: string; payload: unknown }>(sql`
      SELECT DISTINCT ON (failed_delivery.event_id)
        failed_delivery.event_id, failed_delivery.event_type, failed_delivery.payload
      ${undelivered(endpointId, since)}
      ORDER BY failed_delivery.event_id, failed_delivery.created_at DESC
      LIMIT ${MAX_BULK_RETRY}`);
    const ids = await resendDeliveries(
      failed.rows.map((row) => ({
        endpointId,
        eventId: row.event_id,
        eventType: row.event_type,
        payload: row.payload,
      })),
    );
    return ids.length;
  },
};
