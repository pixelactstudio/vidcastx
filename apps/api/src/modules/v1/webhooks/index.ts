import { recordAudit } from "@server/audit/record";
import { accessControl } from "@server/auth";
import { FEATURE_OFF, features } from "@server/lib/features";
import { operation } from "@server/openapi/operation";
import { sendTestEvent } from "@server/webhooks/emit";
import { Elysia } from "elysia";

import {
  CreatedWebhookResponse,
  CreateWebhookBody,
  DeleteWebhookResponse,
  DeliveryIdParam,
  DeliveryListQuery,
  DeliveryListResponse,
  DeliveryResponse,
  ErrorResponse,
  RetryFailedBody,
  RetryFailedResponse,
  RotatedSecretResponse,
  RotateSecretBody,
  TestEventResponse,
  UpdateWebhookBody,
  WebhookDetailResponse,
  WebhookIdParam,
  WebhookListResponse,
  WebhookResponse,
} from "./model";
import { WebhookService } from "./service";

const errors = { 401: ErrorResponse, 403: ErrorResponse };

/** An audit entry about a webhook endpoint (MKT-15). */
function webhookChange(
  orgId: string,
  endpoint: { id: string; url: string },
  action: string,
  details?: Record<string, string | number | boolean | null>,
) {
  return { orgId, action, targetType: "webhook", targetId: endpoint.id, targetLabel: endpoint.url, details };
}

/**
 * Operations on one endpoint (/webhooks/:id/*). The endpoint is resolved
 * once, scoped to the caller's org, and injected into the handlers.
 */
const webhookItemController = new Elysia({
  prefix: "/:id",
  name: "webhook-item-controller",
})
  // WEBHOOKS_ENABLED=false: every route answers 404, before any auth check.
  .onBeforeHandle(function requireWebhooksEnabled({ status }) {
    return features.webhooks ? undefined : status(404, FEATURE_OFF);
  })
  .use(accessControl)
  .guard({ principal: true, params: WebhookIdParam })
  .resolve(async function loadEndpoint({ params, principal, status }) {
    const endpoint = await WebhookService.get(principal.orgId, params.id);
    if (!endpoint) return status(404, { error: "Webhook not found" });
    return { endpoint };
  })

  .get(
    "/",
    async function getWebhook({ endpoint }) {
      return { ...endpoint, ...(await WebhookService.health(endpoint)) };
    },
    {
      requireManager: true,
      detail: operation("Webhooks", "Get a webhook endpoint", {
        description:
          "The endpoint with how its deliveries go: the success rate, what is being retried or gave up, the last failure, and when a failing endpoint is turned off by itself.",
      }),
      response: { 200: WebhookDetailResponse, 404: ErrorResponse, ...errors },
    },
  )

  .patch(
    "/",
    async function updateWebhook({ endpoint, body, principal, request, status }) {
      const result = await WebhookService.update(principal.orgId, endpoint.id, body);
      if (!result) return status(404, { error: "Webhook not found" });
      if (!result.ok) return status(400, { error: result.error });
      await recordAudit(
        principal,
        request,
        webhookChange(principal.orgId, result.endpoint, "webhook.updated", {
          changed: Object.keys(body).toSorted().join(","),
        }),
      );

      return result.endpoint;
    },
    {
      requireManager: true,
      detail: operation("Webhooks", "Update a webhook endpoint"),
      body: UpdateWebhookBody,
      response: { 200: WebhookResponse, 400: ErrorResponse, 404: ErrorResponse, ...errors },
    },
  )

  .delete(
    "/",
    async function deleteWebhook({ endpoint, principal, request }) {
      await WebhookService.remove(principal.orgId, endpoint.id);
      await recordAudit(principal, request, webhookChange(principal.orgId, endpoint, "webhook.deleted"));
      return { status: "deleted" as const, id: endpoint.id };
    },
    {
      requireManager: true,
      detail: operation("Webhooks", "Delete a webhook endpoint"),
      response: { 200: DeleteWebhookResponse, 404: ErrorResponse, ...errors },
    },
  )

  .post(
    "/rotate-secret",
    async function rotateWebhookSecret({ endpoint, principal, body, request, status }) {
      const rotated = await WebhookService.rotateSecret(principal.orgId, endpoint.id, body?.expiresInSeconds ?? 0);
      if (!rotated) return status(404, { error: "Webhook not found" });
      await recordAudit(
        principal,
        request,
        webhookChange(principal.orgId, endpoint, "webhook.secret_rotated", {
          overlapSeconds: body?.expiresInSeconds ?? 0,
        }),
      );
      return rotated;
    },
    {
      requireManager: true,
      detail: operation("Webhooks", "Rotate the signing secret", {
        description:
          "Issues a new signing secret, shown only in this response. The old one stops signing at once, or with `expiresInSeconds` keeps signing next to the new one for that long: each delivery then carries two `v1=` signatures, so receivers can switch secrets without rejecting events.",
      }),
      body: RotateSecretBody,
      response: { 200: RotatedSecretResponse, 404: ErrorResponse, ...errors },
    },
  )

  .get(
    "/deliveries",
    async function listWebhookDeliveries({ endpoint, query }) {
      return WebhookService.listDeliveries(endpoint.id, {
        ...query,
        limit: query.limit ?? 50,
        since: query.since ? new Date(query.since) : undefined,
      });
    },
    {
      requireManager: true,
      detail: operation("Webhooks", "List deliveries", {
        description:
          "The delivery log of one endpoint, newest first: status, attempts, the last error and the start of the receiver's last response. Filter by `status`, `eventType` and `since`; page with `nextCursor`.",
      }),
      query: DeliveryListQuery,
      response: { 200: DeliveryListResponse, 404: ErrorResponse, ...errors },
    },
  )

  .post(
    "/deliveries/retry-failed",
    async function retryFailedWebhookDeliveries({ endpoint, body }) {
      return { queued: await WebhookService.retryFailed(endpoint.id, body?.since ? new Date(body.since) : undefined) };
    },
    {
      requireManager: true,
      detail: operation("Webhooks", "Resend failed deliveries", {
        description:
          "Sends again every event whose delivery to this endpoint failed (at most 1000; since `since` when given), unless it was delivered since. Each is a new delivery of the same event, with the same event id.",
      }),
      body: RetryFailedBody,
      response: { 200: RetryFailedResponse, 404: ErrorResponse, ...errors },
    },
  )

  .get(
    "/deliveries/:deliveryId",
    async function getWebhookDelivery({ endpoint, params, status }) {
      const delivery = await WebhookService.getDelivery(endpoint.id, params.deliveryId);
      return delivery ?? status(404, { error: "Delivery not found" });
    },
    {
      requireManager: true,
      detail: operation("Webhooks", "Get a delivery"),
      params: DeliveryIdParam,
      response: { 200: DeliveryResponse, 404: ErrorResponse, ...errors },
    },
  )

  .post(
    "/deliveries/:deliveryId/retry",
    async function retryWebhookDelivery({ endpoint, params, status }) {
      const deliveryId = await WebhookService.redeliver(endpoint.id, params.deliveryId);
      return deliveryId ? { deliveryId } : status(404, { error: "Delivery not found" });
    },
    {
      requireManager: true,
      detail: operation("Webhooks", "Resend a delivery", {
        description:
          "Sends the delivery's event again as a new delivery (same event id, fresh attempts), whatever its status.",
      }),
      params: DeliveryIdParam,
      response: { 200: TestEventResponse, 404: ErrorResponse, ...errors },
    },
  )

  .post(
    "/test",
    async function sendWebhookTest({ endpoint }) {
      return { deliveryId: await sendTestEvent(endpoint.id) };
    },
    {
      requireManager: true,
      detail: operation("Webhooks", "Send a test event", {
        description: "Queues a `webhook.test` event for this endpoint, whatever its event filter or state.",
      }),
      response: { 200: TestEventResponse, 404: ErrorResponse, ...errors },
    },
  );

/**
 * Webhook endpoints of the caller's org. Owners, admins and API keys only:
 * endpoints receive every video event, so members cannot add one.
 */
export const webhookController = new Elysia({
  prefix: "/webhooks",
  name: "webhook-controller",
})
  .onBeforeHandle(function requireWebhooksEnabled({ status }) {
    return features.webhooks ? undefined : status(404, FEATURE_OFF);
  })
  .use(accessControl)
  .guard({ principal: true })

  .post(
    "/",
    async function createWebhook({ body, principal, request, status }) {
      const result = await WebhookService.create(principal.orgId, body);
      if (!result.ok) return status(result.code, { error: result.error });
      await recordAudit(principal, request, webhookChange(principal.orgId, result.endpoint, "webhook.created"));
      return result.endpoint;
    },
    {
      requireManager: true,
      detail: operation("Webhooks", "Create a webhook endpoint", {
        description:
          "The signing secret is returned once, in this response. Verify every delivery with it (see [Verifying webhooks](/docs/api-reference/verifying-webhooks)). Send an `Idempotency-Key` header to make retries safe: the same key and body within 24 hours returns the first response.",
      }),
      idempotent: true,
      body: CreateWebhookBody,
      response: { 200: CreatedWebhookResponse, 400: ErrorResponse, 409: ErrorResponse, 422: ErrorResponse, ...errors },
    },
  )

  .get(
    "/",
    async function listWebhooks({ principal }) {
      return { webhooks: await WebhookService.list(principal.orgId) };
    },
    {
      requireManager: true,
      detail: operation("Webhooks", "List webhook endpoints"),
      response: { 200: WebhookListResponse, ...errors },
    },
  )

  .use(webhookItemController);
