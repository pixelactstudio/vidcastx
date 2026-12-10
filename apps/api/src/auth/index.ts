import { Elysia } from "elysia";

import type { PrincipalResult } from "./principal";
import type { RateLimitDecision } from "./rate-limit";
import { canManage, resolvePrincipal, VIEWER_FORBIDDEN } from "./principal";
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
 *   organization is over its request rate).
 * - `requireManager: true` additionally requires an owner or admin role.
 *   Use it on destructive routes. API keys carry the admin role.
 * - `requireFullLibrary: true` additionally rejects people limited to some
 *   folders (direct uploads, live streams: they are not filed by folder).
 * - `requireSession: true` additionally rejects API keys (a key must not
 *   mint or revoke keys).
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

export const accessControl = new Elysia({ name: "access-control" })
  .macro("principal", {
    async resolve({ request, set, status }) {
      const result = await principalFor(request);
      if (result.ok) {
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
    beforeHandle({ principal, status }) {
      return canManage(principal.role)
        ? undefined
        : status(403, { error: "This action requires an owner or admin role" });
    },
  })
  .macro("requireFullLibrary", {
    principal: true,
    beforeHandle({ principal, status }) {
      return principal.folderIds === null
        ? undefined
        : status(403, { error: "This needs access to the whole library; you are limited to some folders" });
    },
  })
  .macro("requireSession", {
    principal: true,
    beforeHandle({ principal, status }) {
      return principal.apiKeyId === null
        ? undefined
        : status(403, { error: "API keys cannot perform this action; sign in instead" });
    },
  });
