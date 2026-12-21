import { accessControl } from "@server/auth";
import { isInstanceAdmin } from "@server/auth/instance-admin";
import { operation } from "@server/openapi/operation";
import { Elysia } from "elysia";

import { ErrorResponse, OrganizationLimitsResponse, OrgIdParam, UpdateOrganizationLimitsBody } from "./model";
import { OrganizationLimitsService } from "./service";

const NOT_ADMIN = "Only an instance administrator (INSTANCE_ADMIN_EMAILS) can do this";

/** The caller's own organization's limits; every member may read them. */
export const organizationLimitsController = new Elysia({
  prefix: "/organization/limits",
  name: "organization-limits-controller",
})
  .use(accessControl)
  .guard({ principal: true })
  .get(
    "/",
    async function getOrganizationLimits({ principal, status }) {
      const limits = await OrganizationLimitsService.get(principal.orgId);
      if (!limits) return status(404, { error: "Organization not found" });
      return limits;
    },
    {
      detail: operation("Organization", "Get the organization's media limits", {
        description:
          "Transcodes at once, live streams, DVR window, simulcast targets per stream, upload size and the storage, monthly encoding and monthly live streaming quotas (0: none). `effective` is what applies; `overrides` are the values an instance administrator set for this organization, `instance` the server's own. Any member can read them.",
      }),
      response: { 200: OrganizationLimitsResponse, 401: ErrorResponse, 404: ErrorResponse },
    },
  );

/** Any organization's limits, for the instance's administrators (`INSTANCE_ADMIN_EMAILS`), signed in. */
export const adminOrganizationLimitsController = new Elysia({
  prefix: "/admin/organizations/:id/limits",
  name: "admin-organization-limits-controller",
})
  .use(accessControl)
  .guard({ principal: true, params: OrgIdParam })
  .onBeforeHandle(async function requireInstanceAdmin({ principal, status }) {
    if (!(await isInstanceAdmin(principal.userId))) return status(403, { error: NOT_ADMIN });
    return undefined;
  })
  .get(
    "/",
    async function getAnyOrganizationLimits({ params, status }) {
      const limits = await OrganizationLimitsService.get(params.id);
      if (!limits) return status(404, { error: "Organization not found" });
      return limits;
    },
    {
      requireSession: true,
      detail: operation("Admin", "Get an organization's media limits", {
        auth: "session",
        description: "For instance administrators (`INSTANCE_ADMIN_EMAILS`), signed in.",
      }),
      response: { 200: OrganizationLimitsResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  )
  .patch(
    "/",
    async function updateAnyOrganizationLimits({ params, body, status }) {
      const limits = await OrganizationLimitsService.update(params.id, body);
      if (!limits) return status(404, { error: "Organization not found" });
      console.warn(`[admin] Changed the media limits of organization ${params.id}`, body);
      return limits;
    },
    {
      requireSession: true,
      detail: operation("Admin", "Change an organization's media limits", {
        auth: "session",
        description:
          "Send only what changes; `null` returns a limit to the instance's value. Applies at once: the dispatcher, live stream and simulcast creation, DVR checks and uploads read it on every request. Lowering a limit never stops what already runs. For instance administrators (`INSTANCE_ADMIN_EMAILS`), signed in.",
      }),
      body: UpdateOrganizationLimitsBody,
      response: {
        200: OrganizationLimitsResponse,
        400: ErrorResponse,
        401: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
      },
    },
  );
