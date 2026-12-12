import { recordAudit } from "@server/audit/record";
import { accessControl } from "@server/auth";
import { operation } from "@server/openapi/operation";
import { Elysia } from "elysia";

import {
  ApiKeyIdParam,
  ApiKeyResponse,
  ApiKeyListResponse,
  CreateApiKeyBody,
  CreatedApiKeyResponse,
  ErrorResponse,
  RevokeApiKeyResponse,
  UpdateApiKeyBody,
} from "./model";
import { ApiKeyService } from "./service";

/** An audit entry about an API key: its name and visible prefix, never the secret (MKT-15). */
function keyChange(orgId: string, key: { id: string; name: string; prefix: string }, action: string) {
  return { orgId, action, targetType: "api_key", targetId: key.id, targetLabel: `${key.name} (${key.prefix}…)` };
}

/**
 * Org API keys. Owners and admins manage them from a signed-in session;
 * an API key itself can never create, list or revoke keys.
 */
export const apiKeyController = new Elysia({
  prefix: "/api-keys",
  name: "api-key-controller",
})
  .use(accessControl)
  .guard({ principal: true })

  .post(
    "/",
    async function createApiKey({ body, principal, request, status }) {
      const expiresAt = body.expiresAt === undefined ? undefined : new Date(body.expiresAt);
      if (expiresAt && !(expiresAt.getTime() > Date.now())) {
        return status(400, { error: "expiresAt must be in the future" });
      }
      const created = await ApiKeyService.create(principal.orgId, principal.userId, {
        name: body.name,
        scopes: body.scopes,
        expiresAt,
      });
      await recordAudit(principal, request, keyChange(principal.orgId, created, "api_key.created"));
      return created;
    },
    {
      requireManager: true,
      requireSession: true,
      detail: operation("API Keys", "Create an API key", {
        auth: "session",
        description:
          "The secret is returned once, in this response. Without `scopes` the key gets `admin`: everything an API key can do. Pass `scopes` for a narrower key (a read-only key, an upload-only key) and `expiresAt` for one that stops working on its own. API keys cannot create keys: sign in as an owner or admin. Send an `Idempotency-Key` header to make retries safe: the same key and body within 24 hours returns the first response.",
      }),
      idempotent: true,
      body: CreateApiKeyBody,
      response: {
        200: CreatedApiKeyResponse,
        400: ErrorResponse,
        401: ErrorResponse,
        403: ErrorResponse,
        409: ErrorResponse,
        422: ErrorResponse,
      },
    },
  )

  .get(
    "/",
    async function listApiKeys({ principal }) {
      return { keys: await ApiKeyService.list(principal.orgId) };
    },
    {
      requireManager: true,
      requireSession: true,
      detail: operation("API Keys", "List API keys", { auth: "session" }),
      response: { 200: ApiKeyListResponse, 401: ErrorResponse, 403: ErrorResponse },
    },
  )

  .patch(
    "/:id",
    async function updateApiKey({ params, body, principal, request, status }) {
      if (body.name === undefined && body.scopes === undefined) {
        return status(400, { error: "Send a name, scopes or both" });
      }
      const key = await ApiKeyService.update(principal.orgId, params.id, body);
      if (!key) return status(404, { error: "API key not found" });
      await recordAudit(principal, request, keyChange(principal.orgId, key, "api_key.updated"));
      return key;
    },
    {
      requireManager: true,
      requireSession: true,
      detail: operation("API Keys", "Update an API key", {
        auth: "session",
        description:
          "Changes the key's name or scopes; the secret stays the same. New scopes apply from the key's next request.",
      }),
      params: ApiKeyIdParam,
      body: UpdateApiKeyBody,
      response: { 200: ApiKeyResponse, 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  )

  .delete(
    "/:id",
    async function revokeApiKey({ params, principal, request, status }) {
      const revoked = await ApiKeyService.revoke(principal.orgId, params.id);
      if (!revoked) return status(404, { error: "API key not found" });
      await recordAudit(principal, request, {
        orgId: principal.orgId,
        action: "api_key.revoked",
        targetType: "api_key",
        targetId: params.id,
      });
      return { status: "revoked" as const, id: params.id };
    },
    {
      requireManager: true,
      requireSession: true,
      detail: operation("API Keys", "Revoke an API key", { auth: "session" }),
      params: ApiKeyIdParam,
      response: { 200: RevokeApiKeyResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  );
