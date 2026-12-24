import type { AuditCaller } from "@server/audit/record";
import type { SignedIn } from "@server/auth/session";
import { recordAudit } from "@server/audit/record";
import { sessionAccess } from "@server/auth/session";
import {
  OrganizationDomainListResponse,
  OrganizationDomainResponse,
} from "@server/modules/v1/organization-domains/model";
import { OrganizationDomainService, presentDomain } from "@server/modules/v1/organization-domains/service";
import { operation } from "@server/openapi/operation";
import { Elysia } from "elysia";

import {
  AdminActionResponse,
  AdminDomainListResponse,
  AdminListQuery,
  AdminOrganizationListResponse,
  AdminStats,
  AdminUserListResponse,
  DomainParams,
  ErrorResponse,
  IdParam,
  ReasonBody,
} from "./model";
import { AdminService, organizationsOfUser } from "./service";

function adminCaller(signedIn: SignedIn): AuditCaller {
  return { userId: signedIn.user.id, apiKeyId: null, instanceAdmin: true };
}

/** Note an administrator's action on a person in the log of every organization they belong to. */
async function auditUser(
  signedIn: SignedIn,
  request: Request,
  target: { id: string; name: string; email: string },
  action: string,
) {
  const orgIds = await organizationsOfUser(target.id);
  await Promise.all(
    orgIds.map(async (orgId) =>
      recordAudit(adminCaller(signedIn), request, {
        orgId,
        action,
        targetType: "user",
        targetId: target.id,
        targetLabel: `${target.name} <${target.email}>`,
      }),
    ),
  );
}

async function auditOrganization(
  signedIn: SignedIn,
  request: Request,
  org: { id: string; name: string },
  action: string,
  reason?: string | null,
) {
  await recordAudit(adminCaller(signedIn), request, {
    orgId: org.id,
    action,
    targetType: "organization",
    targetId: org.id,
    targetLabel: org.name,
    ...(reason ? { details: { reason } } : {}),
  });
}

/** The reason an administrator typed, or null when blank. */
function reasonOf(body: { reason?: string }): string | null {
  const reason = body.reason?.trim() ?? "";
  return reason === "" ? null : reason;
}

const NOT_YOURSELF = "Instance administrators cannot do this to their own account";

/**
 * The instance administration area (DATA-20): the people `INSTANCE_ADMIN_EMAILS`
 * names, signed in with a verified address, list every account and
 * organization, suspend and remove them. Needs no active organization; API
 * keys are refused.
 */
export const adminController = new Elysia({ prefix: "/admin", name: "admin-controller" })
  .use(sessionAccess)
  .guard({ instanceAdmin: true })

  .get(
    "/stats",
    async function getAdminStats() {
      return AdminService.stats();
    },
    {
      detail: operation("Admin", "Get the server's totals", { auth: "session" }),
      response: { 200: AdminStats, 401: ErrorResponse, 403: ErrorResponse },
    },
  )

  .get(
    "/domains",
    async function listDomains({ query }) {
      return AdminService.listDomains(query);
    },
    {
      detail: operation("Admin", "List every email domain", {
        auth: "session",
        description: "Newest first; `search` matches a domain or an organization's name.",
      }),
      query: AdminListQuery,
      response: { 200: AdminDomainListResponse, 401: ErrorResponse, 403: ErrorResponse },
    },
  )

  .get(
    "/users",
    async function listUsers({ query }) {
      return AdminService.listUsers(query);
    },
    {
      detail: operation("Admin", "List users", {
        auth: "session",
        description: "Newest first; `search` matches a name or email.",
      }),
      query: AdminListQuery,
      response: { 200: AdminUserListResponse, 401: ErrorResponse, 403: ErrorResponse },
    },
  )

  .post(
    "/users/:id/ban",
    async function banUser({ params, body, signedIn, request, status }) {
      if (params.id === signedIn.user.id) return status(400, { error: NOT_YOURSELF });
      const target = await AdminService.findUser(params.id);
      if (!target) return status(404, { error: "User not found" });
      const result = await AdminService.ban(params.id, reasonOf(body));
      if (!result.ok) return status(result.code, { error: result.error });
      await auditUser(signedIn, request, target, "user.suspended");
      return { status: "suspended", id: params.id };
    },
    {
      detail: operation("Admin", "Suspend a user", {
        auth: "session",
        description: "Ends every session; the person cannot sign in until the suspension is lifted.",
      }),
      params: IdParam,
      body: ReasonBody,
      response: {
        200: AdminActionResponse,
        400: ErrorResponse,
        401: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
      },
    },
  )

  .post(
    "/users/:id/unban",
    async function unbanUser({ params, signedIn, request, status }) {
      const target = await AdminService.findUser(params.id);
      if (!target) return status(404, { error: "User not found" });
      const result = await AdminService.unban(params.id);
      if (!result.ok) return status(result.code, { error: result.error });
      await auditUser(signedIn, request, target, "user.unsuspended");
      return { status: "active", id: params.id };
    },
    {
      detail: operation("Admin", "Lift a user's suspension", { auth: "session" }),
      params: IdParam,
      response: { 200: AdminActionResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  )

  .delete(
    "/users/:id",
    async function removeUser({ params, signedIn, request, status }) {
      if (params.id === signedIn.user.id) return status(400, { error: NOT_YOURSELF });
      const target = await AdminService.findUser(params.id);
      if (!target) return status(404, { error: "User not found" });
      const result = await AdminService.removeUser(params.id);
      if (!result.ok) return status(result.code, { error: result.error });
      await auditUser(signedIn, request, target, "user.deleted");
      return { status: "scheduled_for_deletion", id: params.id };
    },
    {
      detail: operation("Admin", "Delete a user", {
        auth: "session",
        description:
          "Schedules the account for deletion with the usual grace period and ends its sessions. 409 while it is the only owner of an organization.",
      }),
      params: IdParam,
      response: {
        200: AdminActionResponse,
        400: ErrorResponse,
        401: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
      },
    },
  )

  .get(
    "/organizations",
    async function listOrganizations({ query }) {
      return AdminService.listOrganizations(query);
    },
    {
      detail: operation("Admin", "List organizations", {
        auth: "session",
        description: "Newest first, with members, videos and storage; `search` matches a name or slug.",
      }),
      query: AdminListQuery,
      response: { 200: AdminOrganizationListResponse, 401: ErrorResponse, 403: ErrorResponse },
    },
  )

  .post(
    "/organizations/:id/suspend",
    async function suspendOrganization({ params, body, signedIn, request, status }) {
      const org = await AdminService.findOrganization(params.id);
      if (!org) return status(404, { error: "Organization not found" });
      const reason = reasonOf(body);
      const result = await AdminService.setSuspended(params.id, true, reason);
      if (!result.ok) return status(result.code, { error: result.error });
      await auditOrganization(signedIn, request, org, "organization.suspended", reason);
      return { status: "suspended", id: params.id };
    },
    {
      detail: operation("Admin", "Suspend an organization", {
        auth: "session",
        description: "Nobody can use it, its API keys stop working and its videos and live streams stop playing.",
      }),
      params: IdParam,
      body: ReasonBody,
      response: { 200: AdminActionResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  )

  .post(
    "/organizations/:id/unsuspend",
    async function unsuspendOrganization({ params, signedIn, request, status }) {
      const org = await AdminService.findOrganization(params.id);
      if (!org) return status(404, { error: "Organization not found" });
      const result = await AdminService.setSuspended(params.id, false, null);
      if (!result.ok) return status(result.code, { error: result.error });
      await auditOrganization(signedIn, request, org, "organization.unsuspended");
      return { status: "active", id: params.id };
    },
    {
      detail: operation("Admin", "Lift an organization's suspension", { auth: "session" }),
      params: IdParam,
      response: { 200: AdminActionResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  )

  .delete(
    "/organizations/:id",
    async function removeOrganization({ params, signedIn, request, status }) {
      const org = await AdminService.findOrganization(params.id);
      if (!org) return status(404, { error: "Organization not found" });
      const result = await AdminService.removeOrganization(params.id);
      if (!result.ok) return status(result.code, { error: result.error });
      await auditOrganization(signedIn, request, org, "organization.deleted");
      return { status: "scheduled_for_deletion", id: params.id };
    },
    {
      detail: operation("Admin", "Delete an organization", {
        auth: "session",
        description: "Schedules it for deletion with the usual grace period; its videos stop playing at once.",
      }),
      params: IdParam,
      response: { 200: AdminActionResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  )

  .get(
    "/organizations/:id/domains",
    async function listOrganizationDomains({ params }) {
      const rows = await OrganizationDomainService.list(params.id);
      return { domains: rows.map((row) => presentDomain(row)) };
    },
    {
      detail: operation("Admin", "List an organization's email domains", { auth: "session" }),
      params: IdParam,
      response: { 200: OrganizationDomainListResponse, 401: ErrorResponse, 403: ErrorResponse },
    },
  )

  .post(
    "/organizations/:id/domains/:domainId/verify",
    async function verifyOrganizationDomain({ params, signedIn, request, status }) {
      const result = await OrganizationDomainService.verify(params.id, params.domainId, { trusted: true });
      if (!result.ok) return status(result.code, { error: result.error });
      await recordAudit(adminCaller(signedIn), request, {
        orgId: params.id,
        action: "domain.verified",
        targetType: "domain",
        targetId: result.domain.id,
        targetLabel: result.domain.domain,
      });
      return presentDomain(result.domain);
    },
    {
      detail: operation("Admin", "Verify an organization's email domain", {
        auth: "session",
        description:
          "Marks the domain verified without a DNS check, for domains the administrator knows the organization owns.",
      }),
      params: DomainParams,
      response: {
        200: OrganizationDomainResponse,
        400: ErrorResponse,
        401: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
      },
    },
  );
