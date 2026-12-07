import { Elysia } from "elysia";

import type { PrincipalResult } from "./principal";
import { canManage, resolvePrincipal } from "./principal";

export type { OrgRole, Principal } from "./principal";

/**
 * Access control for /v1.
 *
 * - `principal: true` resolves `{ userId, orgId, role }` for the caller, or
 *   answers 401 (no credentials, or the user is deleted), 400 (no active org) or
 *   403 (not a member, or the organization is deleted).
 * - `requireManager: true` additionally requires an owner or admin role.
 *   Use it on destructive routes. API keys carry the admin role.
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

export const accessControl = new Elysia({ name: "access-control" })
  .macro("principal", {
    async resolve({ request, status }) {
      const result = await principalFor(request);
      if (result.ok) return { principal: result.principal };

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
  .macro("requireSession", {
    principal: true,
    beforeHandle({ principal, status }) {
      return principal.apiKeyId === null
        ? undefined
        : status(403, { error: "API keys cannot perform this action; sign in instead" });
    },
  });
