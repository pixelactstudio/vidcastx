import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { organization } from "@vidcastx/database/schema/auth-schema";
import { webhookDeliveries } from "@vidcastx/database/schema/webhook-schema";
import { webhookRetryDelayMs } from "@vidcastx/queue/webhooks";
import { redis } from "@vidcastx/redis";

import type { ResolveHost } from "./url-guard";
import { recordEndpointFailure, recordEndpointSuccess } from "./health";
import { openSecret } from "./secret-store";
import { webhookSettings } from "./settings";
import { SIGNATURE_HEADER, signWebhookPayload } from "./signature";
import { pinToAddress, resolveWebhookTarget } from "./url-guard";

/** A receiver gets this long to answer before the attempt counts as failed. */
export const DELIVERY_TIMEOUT_MS = 10_000;
const MAX_ERROR_LENGTH = 500;
/** How much of a receiver's response body the log keeps. */
export const MAX_RESPONSE_BODY_LENGTH = 1024;

/** Headers that let a receiver dedupe and order deliveries before parsing the body (AI-33). */
const EVENT_ID_HEADER = "Vidcastx-Event-Id";
const DELIVERY_ID_HEADER = "Vidcastx-Delivery-Id";
const ATTEMPT_HEADER = "Vidcastx-Attempt";

export interface AttemptContext {
  /** 1-based number of this attempt. */
  attempt: number;
  maxAttempts: number;
  /** Retry base delay, to record when the next attempt is due. */
  baseDelayMs?: number;
}

/**
 * - `succeeded`: 2xx received.
 * - `retry`: this attempt failed and another one is due — the caller must retry.
 * - `failed`: gave up (last attempt, endpoint disabled, or URL now blocked).
 * - `skipped`: the delivery is gone or already settled; nothing was sent.
 * - `busy`: the endpoint already has `WEBHOOK_ENDPOINT_CONCURRENCY` deliveries
 *   in flight; nothing was sent and no attempt was used — try again shortly.
 */
export type AttemptOutcome = "succeeded" | "retry" | "failed" | "skipped" | "busy";

type SendResult =
  | { ok: true; code: number; body: string | null }
  | { ok: false; code: number | null; error: string; body: string | null };

/** What identifies one POST to the receiver, besides the body. */
interface DeliveryHeaders {
  signature: string;
  eventId: string;
  deliveryId: string;
  attempt: number;
}

function truncate(message: string): string {
  return message.length > MAX_ERROR_LENGTH ? `${message.slice(0, MAX_ERROR_LENGTH - 1)}…` : message;
}

/** Where one request goes: the URL to connect to plus what the origin must still see. */
interface RequestTarget {
  url: string;
  host: string | undefined;
  serverName: string | undefined;
}

/** The start of a response body, or null when it is empty or unreadable. */
async function responseExcerpt(response: Response): Promise<string | null> {
  try {
    const text = await response.text();
    if (text === "") return null;
    return text.length > MAX_RESPONSE_BODY_LENGTH ? text.slice(0, MAX_RESPONSE_BODY_LENGTH) : text;
  } catch (error) {
    // The receiver answered; a body cut off mid-stream changes nothing about the outcome.
    if (error instanceof Error) {
      console.warn(`[webhooks] Could not read a response body: ${error.name}: ${error.message}`);
      return null;
    }
    throw error;
  }
}

async function sendTo(
  target: RequestTarget,
  headers: DeliveryHeaders,
  body: string,
  signal: AbortSignal,
): Promise<SendResult> {
  try {
    const response = await fetch(target.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "user-agent": "Vidcastx-Webhooks/1",
        [SIGNATURE_HEADER]: headers.signature,
        [EVENT_ID_HEADER]: headers.eventId,
        [DELIVERY_ID_HEADER]: headers.deliveryId,
        [ATTEMPT_HEADER]: String(headers.attempt),
        ...(target.host ? { host: target.host } : {}),
      },
      body,
      // A redirect could point anywhere, including past the SSRF guard.
      redirect: "manual",
      signal,
      // The certificate is still checked against the real hostname when we connect to a bare IP.
      ...(target.serverName ? { tls: { serverName: target.serverName } } : {}),
    });
    const excerpt = await responseExcerpt(response);
    if (response.status >= 200 && response.status < 300) return { ok: true, code: response.status, body: excerpt };
    return {
      ok: false,
      code: response.status,
      error: `Endpoint responded with HTTP ${String(response.status)}`,
      body: excerpt,
    };
  } catch (error) {
    // Network failures and timeouts are the receiver's problem, not ours: record and retry.
    if (error instanceof Error) {
      return { ok: false, code: null, error: truncate(`${error.name}: ${error.message}`), body: null };
    }
    throw error;
  }
}

/**
 * POST to the endpoint, connecting only to `addresses` (the IPs the SSRF
 * guard validated) so the host is not resolved a second time. With no
 * addresses the URL is used as is. An address that does not answer at all
 * is followed by the next one; any HTTP answer is final. The timeout covers
 * all tries together.
 *
 * https is pinned too: Bun's `fetch` takes the TLS server name from
 * `tls.serverName`, so SNI and the certificate check use the real hostname
 * while the socket goes to the validated IP (a wrong name fails the handshake).
 */
async function send(url: string, headers: DeliveryHeaders, body: string, addresses: string[]): Promise<SendResult> {
  const signal = AbortSignal.timeout(DELIVERY_TIMEOUT_MS);
  const targets: RequestTarget[] =
    addresses.length === 0
      ? [{ url, host: undefined, serverName: undefined }]
      : addresses.map((address) => pinToAddress(url, address));

  let result: SendResult = { ok: false, code: null, error: "No address to connect to", body: null };
  for (const target of targets) {
    result = await sendTo(target, headers, body, signal);
    if (result.ok || result.code !== null) return result;
  }
  return result;
}

async function recordGiveUp(id: string, attempt: number, error: string): Promise<"failed"> {
  await db
    .update(webhookDeliveries)
    .set({ status: "failed", attemptCount: attempt, lastError: error, nextAttemptAt: null })
    .where(eq(webhookDeliveries.id, id));
  return "failed";
}

/** The secrets that sign a delivery now: the current one, plus the replaced one during its overlap window. */
export function signingSecrets(
  endpoint: { id: string; secret: string; previousSecret: string | null; previousSecretExpiresAt: Date | null },
  now: Date,
): string[] {
  const current = openSecret(endpoint.secret, endpoint.id);
  if (!endpoint.previousSecret || !endpoint.previousSecretExpiresAt || endpoint.previousSecretExpiresAt <= now) {
    return [current];
  }
  return [current, openSecret(endpoint.previousSecret, endpoint.id)];
}

const inflightKey = (endpointId: string) => `webhooks:inflight:${endpointId}`;

/**
 * Take one of the endpoint's in-flight slots across every API process
 * (AI-12), so one slow receiver cannot hold every worker slot. The key
 * expires on its own should a process die holding a slot.
 */
async function acquireSlot(endpointId: string): Promise<boolean> {
  const key = inflightKey(endpointId);
  const count = await redis.incr(key);
  await redis.pexpire(key, DELIVERY_TIMEOUT_MS * 3);
  if (count <= webhookSettings.endpointConcurrency) return true;
  await redis.decr(key);
  return false;
}

async function releaseSlot(endpointId: string): Promise<void> {
  await redis.decr(inflightKey(endpointId));
}

/**
 * Make one delivery attempt and record its result on the row. Pure with
 * respect to the queue: the BullMQ worker decides what `retry` and `busy` mean.
 */
export async function attemptDelivery(
  deliveryId: string,
  context: AttemptContext,
  options: { resolve?: ResolveHost } = {},
): Promise<AttemptOutcome> {
  const delivery = await db.query.webhookDeliveries.findFirst({
    where: eq(webhookDeliveries.id, deliveryId),
    columns: { endpointId: true, status: true },
  });
  if (delivery?.status !== "pending") return "skipped";
  if (!(await acquireSlot(delivery.endpointId))) return "busy";
  try {
    return await attemptHeldDelivery(deliveryId, context, options);
  } finally {
    await releaseSlot(delivery.endpointId);
  }
}

async function attemptHeldDelivery(
  deliveryId: string,
  context: AttemptContext,
  { resolve }: { resolve?: ResolveHost } = {},
): Promise<AttemptOutcome> {
  const delivery = await db.query.webhookDeliveries.findFirst({
    where: eq(webhookDeliveries.id, deliveryId),
    with: {
      endpoint: {
        columns: {
          id: true,
          orgId: true,
          url: true,
          secret: true,
          previousSecret: true,
          previousSecretExpiresAt: true,
          enabled: true,
        },
      },
    },
  });
  if (delivery?.status !== "pending") return "skipped";

  const { endpoint } = delivery;
  if (!endpoint.enabled) return recordGiveUp(deliveryId, delivery.attemptCount, "Endpoint is disabled");

  // Events queued before the organization was deleted must not leave the building afterwards.
  const [org] = await db
    .select({ deletedAt: organization.deletedAt })
    .from(organization)
    .where(eq(organization.id, endpoint.orgId));
  if (!org || org.deletedAt) return recordGiveUp(deliveryId, delivery.attemptCount, "Organization was deleted");

  // Resolve once, validate, and connect to what was validated: a second lookup could answer differently.
  const target = await resolveWebhookTarget(endpoint.url, { allowPrivate: webhookSettings.allowPrivateUrls, resolve });
  if (!target.ok) return recordGiveUp(deliveryId, context.attempt, target.error);

  const body = JSON.stringify(delivery.payload);
  const headers: DeliveryHeaders = {
    signature: signWebhookPayload(signingSecrets(endpoint, new Date()), body),
    eventId: delivery.eventId,
    deliveryId,
    attempt: context.attempt,
  };
  const startedAt = performance.now();
  const result = await send(endpoint.url, headers, body, target.addresses);
  const durationMs = Math.round(performance.now() - startedAt);
  const now = new Date();

  if (result.ok) {
    await db
      .update(webhookDeliveries)
      .set({
        status: "succeeded",
        attemptCount: context.attempt,
        lastResponseCode: result.code,
        lastResponseBody: result.body,
        durationMs,
        lastError: null,
        nextAttemptAt: null,
        deliveredAt: now,
      })
      .where(eq(webhookDeliveries.id, deliveryId));
    await recordEndpointSuccess(endpoint.id);
    return "succeeded";
  }

  const isLast = context.attempt >= context.maxAttempts;
  await db
    .update(webhookDeliveries)
    .set({
      status: isLast ? "failed" : "pending",
      attemptCount: context.attempt,
      lastResponseCode: result.code,
      lastResponseBody: result.body,
      durationMs,
      lastError: result.error,
      nextAttemptAt: isLast
        ? null
        : new Date(now.getTime() + webhookRetryDelayMs(context.attempt, context.baseDelayMs)),
    })
    .where(eq(webhookDeliveries.id, deliveryId));
  if (isLast) await recordEndpointFailure(endpoint.id, now);
  return isLast ? "failed" : "retry";
}
