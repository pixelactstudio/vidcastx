import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { organization } from "@vidcastx/database/schema/auth-schema";
import { webhookDeliveries } from "@vidcastx/database/schema/webhook-schema";
import { webhookRetryDelayMs } from "@vidcastx/queue/webhooks";

import { webhookSettings } from "./settings";
import { SIGNATURE_HEADER, signWebhookPayload } from "./signature";
import { checkWebhookUrl } from "./url-guard";

/** A receiver gets this long to answer before the attempt counts as failed. */
export const DELIVERY_TIMEOUT_MS = 10_000;
const MAX_ERROR_LENGTH = 500;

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
 */
export type AttemptOutcome = "succeeded" | "retry" | "failed" | "skipped";

type SendResult = { ok: true; code: number } | { ok: false; code: number | null; error: string };

function truncate(message: string): string {
  return message.length > MAX_ERROR_LENGTH ? `${message.slice(0, MAX_ERROR_LENGTH - 1)}…` : message;
}

async function send(url: string, secret: string, body: string): Promise<SendResult> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "user-agent": "VidcastX-Webhooks/1",
        [SIGNATURE_HEADER]: signWebhookPayload(secret, body),
      },
      body,
      // A redirect could point anywhere, including past the SSRF guard.
      redirect: "manual",
      signal: AbortSignal.timeout(DELIVERY_TIMEOUT_MS),
    });
    await response.body?.cancel();
    if (response.status >= 200 && response.status < 300) return { ok: true, code: response.status };
    return { ok: false, code: response.status, error: `Endpoint responded with HTTP ${String(response.status)}` };
  } catch (error) {
    // Network failures and timeouts are the receiver's problem, not ours: record and retry.
    if (error instanceof Error) return { ok: false, code: null, error: truncate(`${error.name}: ${error.message}`) };
    throw error;
  }
}

async function recordGiveUp(id: string, attempt: number, error: string): Promise<"failed"> {
  await db
    .update(webhookDeliveries)
    .set({ status: "failed", attemptCount: attempt, lastError: error, nextAttemptAt: null })
    .where(eq(webhookDeliveries.id, id));
  return "failed";
}

/**
 * Make one delivery attempt and record its result on the row. Pure with
 * respect to the queue: the BullMQ worker decides what `retry` means.
 */
export async function attemptDelivery(deliveryId: string, context: AttemptContext): Promise<AttemptOutcome> {
  const delivery = await db.query.webhookDeliveries.findFirst({
    where: eq(webhookDeliveries.id, deliveryId),
    with: { endpoint: { columns: { orgId: true, url: true, secret: true, enabled: true } } },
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

  const urlCheck = await checkWebhookUrl(endpoint.url, { allowPrivate: webhookSettings.allowPrivateUrls });
  if (!urlCheck.ok) return recordGiveUp(deliveryId, context.attempt, urlCheck.error);

  const result = await send(endpoint.url, endpoint.secret, JSON.stringify(delivery.payload));
  const now = new Date();

  if (result.ok) {
    await db
      .update(webhookDeliveries)
      .set({
        status: "succeeded",
        attemptCount: context.attempt,
        lastResponseCode: result.code,
        lastError: null,
        nextAttemptAt: null,
        deliveredAt: now,
      })
      .where(eq(webhookDeliveries.id, deliveryId));
    return "succeeded";
  }

  const isLast = context.attempt >= context.maxAttempts;
  await db
    .update(webhookDeliveries)
    .set({
      status: isLast ? "failed" : "pending",
      attemptCount: context.attempt,
      lastResponseCode: result.code,
      lastError: result.error,
      nextAttemptAt: isLast
        ? null
        : new Date(now.getTime() + webhookRetryDelayMs(context.attempt, context.baseDelayMs)),
    })
    .where(eq(webhookDeliveries.id, deliveryId));
  return isLast ? "failed" : "retry";
}
