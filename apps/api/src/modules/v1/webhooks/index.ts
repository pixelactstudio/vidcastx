import { accessControl } from "@server/auth";
import { FEATURE_OFF, features } from "@server/lib/features";
import { operation } from "@server/openapi/operation";
import { sendTestEvent } from "@server/webhooks/emit";
import { Elysia } from "elysia";

import {
  CreatedWebhookResponse,
  CreateWebhookBody,
  DeleteWebhookResponse,
  DeliveryListQuery,
  DeliveryListResponse,
  ErrorResponse,
  SecretResponse,
  TestEventResponse,
  UpdateWebhookBody,
  WebhookIdParam,
  WebhookListResponse,
  WebhookResponse,
} from "./model";
import { WebhookService } from "./service";

const errors = { 401: ErrorResponse, 403: ErrorResponse };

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
      return endpoint;
    },
    {
      requireManager: true,
      detail: operation("Webhooks", "Get a webhook endpoint"),
      response: { 200: WebhookResponse, 404: ErrorResponse, ...errors },
    },
  )

  .patch(
    "/",
    async function updateWebhook({ endpoint, body, principal, status }) {
      const result = await WebhookService.update(principal.orgId, endpoint.id, body);
      if (!result) return status(404, { error: "Webhook not found" });
      if (!result.ok) return status(400, { error: result.error });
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
    async function deleteWebhook({ endpoint, principal }) {
      await WebhookService.remove(principal.orgId, endpoint.id);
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
    async function rotateWebhookSecret({ endpoint, principal, status }) {
      const secret = await WebhookService.rotateSecret(principal.orgId, endpoint.id);
      if (!secret) return status(404, { error: "Webhook not found" });
      return { secret };
    },
    {
      requireManager: true,
      detail: operation("Webhooks", "Rotate the signing secret", {
        description:
          "Issues a new signing secret; the old one stops verifying immediately. The secret is shown only in this response.",
      }),
      response: { 200: SecretResponse, 404: ErrorResponse, ...errors },
    },
  )

  .get(
    "/deliveries",
    async function listWebhookDeliveries({ endpoint, query }) {
      return { deliveries: await WebhookService.listDeliveries(endpoint.id, query.limit ?? 50) };
    },
    {
      requireManager: true,
      detail: operation("Webhooks", "List deliveries", {
        description: "The delivery log of one endpoint, newest first: status, attempts and the last error.",
      }),
      query: DeliveryListQuery,
      response: { 200: DeliveryListResponse, 404: ErrorResponse, ...errors },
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
    async function createWebhook({ body, principal, status }) {
      const result = await WebhookService.create(principal.orgId, body);
      if (!result.ok) return status(400, { error: result.error });
      return result.endpoint;
    },
    {
      requireManager: true,
      detail: operation("Webhooks", "Create a webhook endpoint", {
        description:
          "The signing secret is returned once, in this response. Verify every delivery with it (see [Verifying webhooks](/docs/api-reference/verifying-webhooks)).",
      }),
      body: CreateWebhookBody,
      response: { 200: CreatedWebhookResponse, 400: ErrorResponse, ...errors },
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
