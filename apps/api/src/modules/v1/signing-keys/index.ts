import { accessControl } from "@server/auth";
import { operation } from "@server/openapi/operation";
import { Elysia } from "elysia";

import {
  CreatedSigningKeyResponse,
  CreateSigningKeyBody,
  ErrorResponse,
  RevokeSigningKeyResponse,
  SigningKeyIdParam,
  SigningKeyListResponse,
} from "./model";
import { SigningKeyService } from "./service";

/**
 * Playback signing keys (API-09, MKT-31): key pairs whose private half the organization's servers
 * hold, so they sign playback tokens without calling the API. Owners and admins manage them; an API
 * key needs the `admin` scope.
 */
export const signingKeyController = new Elysia({
  prefix: "/signing-keys",
  name: "signing-key-controller",
})
  .use(accessControl)
  .guard({ principal: true })

  .post(
    "/",
    async function createSigningKey({ body, principal }) {
      return SigningKeyService.create(principal.orgId, principal.userId, body.name);
    },
    {
      requireManager: true,
      idempotent: true,
      detail: operation("Signing Keys", "Create a signing key", {
        description:
          "Creates an RS256 key pair and returns the private key once, in this response; Vidcastx keeps only the public key. Your servers sign playback tokens with it: a JWT with the header `kid` set to the key's `id`, `sub` set to the playback ID, `aud` set to `playback` and an `exp`. Tokens signed this way play exactly like tokens from `POST /videos/{id}/playback-token`, for any playback ID of this organization. Keep several keys to rotate: create the new one, move your servers to it, then revoke the old one. Needs an owner or admin role; an API key needs the `admin` scope. Send an `Idempotency-Key` header to make retries safe.",
      }),
      body: CreateSigningKeyBody,
      response: {
        200: CreatedSigningKeyResponse,
        400: ErrorResponse,
        403: ErrorResponse,
        409: ErrorResponse,
        422: ErrorResponse,
      },
    },
  )

  .get(
    "/",
    async function listSigningKeys({ principal }) {
      return { signingKeys: await SigningKeyService.list(principal.orgId) };
    },
    {
      requireManager: true,
      detail: operation("Signing Keys", "List signing keys", {
        description: "Every signing key of the organization, newest first, with its public key. Never the private key.",
      }),
      response: { 200: SigningKeyListResponse, 403: ErrorResponse },
    },
  )

  .delete(
    "/:id",
    async function revokeSigningKey({ params, principal, status }) {
      const revoked = await SigningKeyService.revoke(principal.orgId, params.id);
      if (!revoked) return status(404, { error: "Signing key not found" });
      return { status: "revoked" as const, id: params.id };
    },
    {
      requireManager: true,
      detail: operation("Signing Keys", "Revoke a signing key", {
        description:
          "Tokens signed with the key stop playing, on every API replica within 30 seconds. Cannot be undone.",
      }),
      params: SigningKeyIdParam,
      response: { 200: RevokeSigningKeyResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  );
