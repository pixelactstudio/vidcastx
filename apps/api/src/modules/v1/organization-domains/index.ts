import type { AuditCaller } from "@server/audit/record";

import { recordAudit } from "@server/audit/record";
import { accessControl } from "@server/auth";
import { operation } from "@server/openapi/operation";
import { Elysia } from "elysia";

import {
  AddOrganizationDomainBody,
  DeletedDomainResponse,
  ErrorResponse,
  OrganizationDomainIdParam,
  OrganizationDomainListResponse,
  OrganizationDomainResponse,
  UpdateOrganizationDomainBody,
} from "./model";
import { OrganizationDomainService, presentDomain } from "./service";

/** Record a change to one of the organization's domains (MKT-15). */
async function auditDomain(
  caller: AuditCaller,
  request: Request,
  orgId: string,
  domain: { id: string; domain: string },
  action: string,
  details?: Record<string, string>,
) {
  await recordAudit(caller, request, {
    orgId,
    action,
    targetType: "domain",
    targetId: domain.id,
    targetLabel: domain.domain,
    ...(details ? { details } : {}),
  });
}

/**
 * The organization's email domains (CFGP-12). Once a domain is verified
 * with a DNS TXT record, people who sign up with a verified address at it
 * join the organization with the domain's role.
 */
export const organizationDomainController = new Elysia({
  prefix: "/organization/domains",
  name: "organization-domain-controller",
})
  .use(accessControl)
  .guard({ principal: true })

  .get(
    "/",
    async function listDomains({ principal }) {
      const rows = await OrganizationDomainService.list(principal.orgId);
      return { domains: rows.map((row) => presentDomain(row)) };
    },
    {
      requireManager: true,
      detail: operation("Organization", "List email domains"),
      response: { 200: OrganizationDomainListResponse, 401: ErrorResponse, 403: ErrorResponse },
    },
  )

  .post(
    "/",
    async function addDomain({ body, principal, request, status }) {
      const result = await OrganizationDomainService.add(
        principal.orgId,
        body.domain,
        body.autoJoinRole ?? "member",
        principal.userId,
      );
      if (!result.ok) return status(result.code, { error: result.error });
      await auditDomain(principal, request, principal.orgId, result.domain, "domain.added", {
        autoJoinRole: result.domain.autoJoinRole,
      });
      return presentDomain(result.domain);
    },
    {
      requireManager: true,
      detail: operation("Organization", "Add an email domain", {
        description:
          "Returns the TXT record to publish at the domain. Nothing happens until the domain is verified with it.",
      }),
      body: AddOrganizationDomainBody,
      response: {
        200: OrganizationDomainResponse,
        400: ErrorResponse,
        401: ErrorResponse,
        403: ErrorResponse,
        409: ErrorResponse,
      },
    },
  )

  .post(
    "/:id/verify",
    async function verifyDomain({ params, principal, request, status }) {
      const result = await OrganizationDomainService.verify(principal.orgId, params.id);
      if (!result.ok) return status(result.code, { error: result.error });
      await auditDomain(principal, request, principal.orgId, result.domain, "domain.verified");
      return presentDomain(result.domain);
    },
    {
      requireManager: true,
      detail: operation("Organization", "Verify an email domain", {
        description:
          "Looks up the domain's TXT records. 400 while the record is missing; 409 when another organization verified the domain first.",
      }),
      params: OrganizationDomainIdParam,
      response: {
        200: OrganizationDomainResponse,
        400: ErrorResponse,
        401: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
      },
    },
  )

  .patch(
    "/:id",
    async function updateDomain({ params, body, principal, request, status }) {
      const row = await OrganizationDomainService.setAutoJoinRole(principal.orgId, params.id, body.autoJoinRole);
      if (!row) return status(404, { error: "Domain not found" });
      await auditDomain(principal, request, principal.orgId, row, "domain.updated", { autoJoinRole: row.autoJoinRole });
      return presentDomain(row);
    },
    {
      requireManager: true,
      detail: operation("Organization", "Change an email domain's role"),
      params: OrganizationDomainIdParam,
      body: UpdateOrganizationDomainBody,
      response: { 200: OrganizationDomainResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  )

  .delete(
    "/:id",
    async function removeDomain({ params, principal, request, status }) {
      const row = await OrganizationDomainService.remove(principal.orgId, params.id);
      if (!row) return status(404, { error: "Domain not found" });
      await auditDomain(principal, request, principal.orgId, row, "domain.removed");
      return { status: "deleted" as const, id: row.id };
    },
    {
      requireManager: true,
      detail: operation("Organization", "Remove an email domain", {
        description: "People who already joined through it stay members.",
      }),
      params: OrganizationDomainIdParam,
      response: { 200: DeletedDomainResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  );
