import { accessControl } from "@server/auth";
import { Elysia } from "elysia";

import {
  ApiKeyIdParam,
  ApiKeyListResponse,
  CreateApiKeyBody,
  CreatedApiKeyResponse,
  ErrorResponse,
  RevokeApiKeyResponse,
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
      response: { 200: ApiKeyListResponse, 401: ErrorResponse, 403: ErrorResponse },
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
      params: ApiKeyIdParam,
      response: { 200: RevokeApiKeyResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  );
