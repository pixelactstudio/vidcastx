import type { IdempotencyClaim } from "@server/lib/idempotency";
import {
  claimIdempotencyKey,
  IDEMPOTENCY_HEADER,
  isValidIdempotencyKey,
  releaseIdempotencyKey,
  REPLAYED_HEADER,
  requestFingerprint,
  storeIdempotentResponse,
} from "@server/lib/idempotency";
import { REFUSAL_CODES } from "@server/lib/refusal";
import { Elysia, ElysiaCustomStatusResponse } from "elysia";

import type { Principal, PrincipalResult } from "./principal";
import type { RateLimitDecision } from "./rate-limit";
import { canManage, missingScope, resolvePrincipal, VIEWER_FORBIDDEN } from "./principal";
import { consumeOrgRequest } from "./rate-limit";
import { isViewerWrite } from "./viewer";

/**
 * Access control for /v1.
 *
 * - `principal: true` resolves `{ userId, orgId, role }` for the caller, or
 *   answers 401 (no credentials, or the user is deleted or banned), 400 (no
 *   active org), 403 (not a member, the organization is deleted or
 *   suspended, it requires two-factor authentication the user has not
 *   turned on, or a viewer tries to change something) or 429 (the
 *   organization is over its request rate). An API key also needs the scope
 *   the path and method call for (`scopeForRequest`), else 403.
 * - `requireManager: true` additionally requires an owner or admin role.
 *   Use it on destructive routes. API keys carry the admin role, within their scopes.
 * - `requireFullLibrary: true` additionally rejects people limited to some
 *   folders (direct uploads, live streams: they are not filed by folder).
 * - `requireSession: true` additionally rejects API keys (a key must not
 *   mint or revoke keys).
 * - `idempotent: true` honours an `Idempotency-Key` header (API-21): a retry
 *   with the same key and request gets the first response back, the key on a
 *   different request answers 422, and one still running answers 409.
 */
/**
 * Nested guards (collection + item controllers, `requireManager`) each run
 * the `principal` macro; memoising per request keeps it to one lookup.
 */
const resolvedByRequest = new WeakMap<Request, Promise<PrincipalResult>>();

function principalFor(request: Request): Promise<PrincipalResult> {
  let pending = resolvedByRequest.get(request);
  if (!pending) {
    pending = resolvePrincipal(request.headers);
    resolvedByRequest.set(request, pending);
  }
  return pending;
}

/**
 * The caller, for the checks built on `principal`, or null when the
 * `principal` macro refuses the request (it answers then). On one guard
 * (`.guard({ principal: true, requireFullLibrary: true })`) Elysia runs a
 * macro's `beforeHandle` before the `resolve` of the macro it builds on, so
 * these checks read the memoised lookup instead of the context.
 */
async function callerOf(request: Request): Promise<Principal | null> {
  const result = await principalFor(request);
  return result.ok ? result.principal : null;
}

/** One count per request, however many guards resolve the principal. */
const limitedByRequest = new WeakMap<Request, Promise<RateLimitDecision | null>>();

function rateLimitFor(request: Request, orgId: string): Promise<RateLimitDecision | null> {
  let pending = limitedByRequest.get(request);
  if (!pending) {
    pending = consumeOrgRequest(orgId);
    limitedByRequest.set(request, pending);
  }
  return pending;
}

/** The idempotency key a request claimed, until its response is stored or the key released. */
const claimsByRequest = new WeakMap<Request, IdempotencyClaim>();

/** A stored response, sent as it was the first time. */
function replayed(status: number, body: string): Response {
  return new Response(body, {
    status,
    headers: { "content-type": "application/json", [REPLAYED_HEADER]: "true" },
  });
}

/** The status and JSON body a handler answered with, when it succeeded; null otherwise. */
function successOf(value: unknown, setStatus: number | string | undefined): { status: number; body: string } | null {
  if (value instanceof ElysiaCustomStatusResponse) {
    const code = Number(value.code);
    return code >= 200 && code < 300 ? { status: code, body: JSON.stringify(value.response) } : null;
  }
  if (value instanceof Response) return null;
  const code = typeof setStatus === "number" ? setStatus : 200;
  return code >= 200 && code < 300 ? { status: code, body: JSON.stringify(value) } : null;
}

export const accessControl = new Elysia({ name: "access-control" })
  .macro("principal", {
    async resolve({ request, set, status }) {
      const result = await principalFor(request);
      if (result.ok) {
        const lacking = missingScope(result.principal, request.method, new URL(request.url).pathname);
        if (lacking) return status(403, { error: `This API key lacks the ${lacking} scope` });
        const limit = await rateLimitFor(request, result.principal.orgId);
        if (limit) {
          set.headers["ratelimit-limit"] = String(limit.limit);
          set.headers["ratelimit-remaining"] = String(limit.remaining);
          set.headers["ratelimit-reset"] = String(limit.resetSeconds);
        }
        if (limit && !limit.allowed) {
          set.headers["retry-after"] = String(limit.resetSeconds);
          return status(429, { error: "Too many requests for this organization. Try again later." });
        }
        if (isViewerWrite(result.principal, request)) return status(403, { error: VIEWER_FORBIDDEN });
        return { principal: result.principal };
      }

      switch (result.reason) {
        case "unauthenticated": {
          return status(401, { error: "Unauthorized" });
        }
        case "no_active_org": {
          return status(400, { error: "No active organization. Please select an organization first." });
        }
        case "not_a_member": {
          return status(403, { error: "You are not a member of this organization" });
        }
        case "org_deleted": {
          return status(403, { error: "This organization has been deleted" });
        }
        case "org_suspended": {
          return status(403, { error: "This organization is suspended. Contact the server's administrator." });
        }
        case "two_factor_required": {
          return status(403, {
            error: "This organization requires two-factor authentication. Turn it on in your account settings.",
          });
        }
      }
    },
  })
  .macro("requireManager", {
    principal: true,
    async beforeHandle({ request, status }) {
      const caller = await callerOf(request);
      return !caller || canManage(caller.role)
        ? undefined
        : status(403, { error: "This action requires an owner or admin role" });
    },
  })
  .macro("requireFullLibrary", {
    principal: true,
    async beforeHandle({ request, status }) {
      const caller = await callerOf(request);
      return !caller || caller.folderIds === null
        ? undefined
        : status(403, {
            error: "This needs access to the whole library; you are limited to some folders",
            code: REFUSAL_CODES.fullLibraryRequired,
          });
    },
  })
  .macro("requireSession", {
    principal: true,
    async beforeHandle({ request, status }) {
      const caller = await callerOf(request);
      return !caller || caller.apiKeyId === null
        ? undefined
        : status(403, { error: "API keys cannot perform this action; sign in instead" });
    },
  })
  .macro("idempotent", {
    principal: true,
    async beforeHandle({ request, body, status }) {
      const key = request.headers.get(IDEMPOTENCY_HEADER);
      if (key === null) return;
      if (!isValidIdempotencyKey(key)) {
        return status(400, { error: "Idempotency-Key must be 1 to 255 visible ASCII characters" });
      }
      const fingerprint = requestFingerprint(request.method, new URL(request.url).pathname, body);
      const caller = await callerOf(request);
      if (!caller) return;
      const result = await claimIdempotencyKey(caller.orgId, key, fingerprint);
      switch (result.kind) {
        case "claimed": {
          claimsByRequest.set(request, result.claim);
          return;
        }
        case "replay": {
          return replayed(result.status, result.body);
        }
        case "mismatch": {
          return status(422, { error: "This Idempotency-Key was already used with a different request" });
        }
        case "in_progress": {
          return status(409, { error: "A request with this Idempotency-Key is still in progress; retry shortly" });
        }
      }
    },
    async afterHandle({ request, responseValue, set }) {
      const claim = claimsByRequest.get(request);
      if (!claim) return;
      claimsByRequest.delete(request);
      const success = successOf(responseValue, set.status);
      await (success ? storeIdempotentResponse(claim, success.status, success.body) : releaseIdempotencyKey(claim));
    },
    // A handler that threw never reached `afterHandle`: give the key back so the retry runs.
    async afterResponse({ request }) {
      const claim = claimsByRequest.get(request);
      if (!claim) return;
      claimsByRequest.delete(request);
      await releaseIdempotencyKey(claim);
    },
  });
