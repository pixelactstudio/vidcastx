import type { AuditCaller } from "@server/audit/record";

import { recordAudit } from "@server/audit/record";
import { accessControl } from "@server/auth";
import { operation } from "@server/openapi/operation";
import { Elysia } from "elysia";

import {
  ChildOrganizationIdParam,
  ChildOrganizationListResponse,
  ChildOrganizationResponse,
  CreateChildOrganizationBody,
  DeletedChildResponse,
  ErrorResponse,
  UpdateChildOrganizationBody,
} from "./model";
import { SubOrganizationService } from "./service";

/**
 * Record a change to a child in both logs: the parent's (who did it) and
 * the child's own, so either side can see it (MKT-15).
 */
async function auditChild(
  caller: AuditCaller,
  request: Request,
  parentId: string,
  child: { id: string; name: string },
  action: string,
) {
  const change = { action, targetType: "organization", targetId: child.id, targetLabel: child.name };
  await recordAudit(caller, request, { ...change, orgId: parentId });
  await recordAudit(caller, request, { ...change, orgId: child.id });
}

/**
 * Sub-organizations (MKT-21): a parent organization's owners and admins,
 * and its API keys, create and manage child organizations. In a child they
 * act as admins; an API key reaches a child with the `Vidcastx-Organization`
 * header. One level only.
 */
export const subOrganizationController = new Elysia({
  prefix: "/organization/children",
  name: "sub-organization-controller",
})
  .use(accessControl)
  .guard({ principal: true, requireManager: true })

  .get(
    "/",
    async function listChildOrganizations({ principal }) {
      return { organizations: await SubOrganizationService.list(principal.orgId) };
    },
    {
      detail: operation("Organization", "List sub-organizations", {
        description: "The active organization's children, newest first.",
      }),
      response: { 200: ChildOrganizationListResponse, 401: ErrorResponse, 403: ErrorResponse },
    },
  )

  .post(
    "/",
    async function createChildOrganization({ body, principal, request, status }) {
      const result = await SubOrganizationService.create(principal.orgId, body, principal.userId);
      if (!result.ok) return status(result.code, { error: result.error });
      await auditChild(principal, request, principal.orgId, result.value, "organization.child_created");
      return result.value;
    },
    {
      detail: operation("Organization", "Create a sub-organization", {
        description:
          "The person creating it becomes its owner. The parent's owners and admins act in it as admins, and the parent's API keys reach it with `Vidcastx-Organization: <id>`. A sub-organization cannot have its own.",
      }),
      body: CreateChildOrganizationBody,
      response: {
        200: ChildOrganizationResponse,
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
    async function updateChildOrganization({ params, body, principal, request, status }) {
      const result = await SubOrganizationService.update(principal.orgId, params.id, body);
      if (!result.ok) return status(result.code, { error: result.error });
      await auditChild(principal, request, principal.orgId, result.value, "organization.child_updated");
      return result.value;
    },
    {
      detail: operation("Organization", "Rename a sub-organization"),
      params: ChildOrganizationIdParam,
      body: UpdateChildOrganizationBody,
      response: {
        200: ChildOrganizationResponse,
        400: ErrorResponse,
        401: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
      },
    },
  )

  .delete(
    "/:id",
    async function deleteChildOrganization({ params, principal, request, status }) {
      const child = await SubOrganizationService.remove(principal.orgId, params.id);
      if (!child) return status(404, { error: "Sub-organization not found" });
      await auditChild(principal, request, principal.orgId, child, "organization.child_deleted");
      return { status: "deleted" as const, id: child.id };
    },
    {
      detail: operation("Organization", "Delete a sub-organization", {
        description:
          "Schedules it for deletion with the same grace period as any organization. Its videos and live streams stop playing at once.",
      }),
      params: ChildOrganizationIdParam,
      response: { 200: DeletedChildResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  );
