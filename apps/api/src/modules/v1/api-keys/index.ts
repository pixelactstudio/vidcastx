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
    async function createApiKey({ body, principal }) {
      return ApiKeyService.create(principal.orgId, principal.userId, body.name);
    },
    {
      requireManager: true,
      requireSession: true,
      detail: operation("API Keys", "Create an API key", {
        auth: "session",
        description:
          "The secret is returned once, in this response. API keys cannot create keys: sign in as an owner or admin.",
      }),
      body: CreateApiKeyBody,
      response: { 200: CreatedApiKeyResponse, 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse },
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
    async function renameApiKey({ params, body, principal, status }) {
      const key = await ApiKeyService.rename(principal.orgId, params.id, body.name);
      if (!key) return status(404, { error: "API key not found" });
      return key;
    },
    {
      requireManager: true,
      requireSession: true,
      detail: operation("API Keys", "Rename an API key", {
        auth: "session",
        description: "Changes the key's name only; the secret and everything using it keep working.",
      }),
      params: ApiKeyIdParam,
      body: UpdateApiKeyBody,
      response: { 200: ApiKeyResponse, 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  )

  .delete(
    "/:id",
    async function revokeApiKey({ params, principal, status }) {
      const revoked = await ApiKeyService.revoke(principal.orgId, params.id);
      if (!revoked) return status(404, { error: "API key not found" });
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
