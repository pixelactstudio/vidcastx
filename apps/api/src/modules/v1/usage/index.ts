import { accessControl } from "@server/auth";
import { sessionAccess } from "@server/auth/session";
import { operation } from "@server/openapi/operation";
import { organizationExists, organizationUsage, usagePeriod } from "@server/usage/report";
import { Elysia } from "elysia";

import { ErrorResponse, OrgIdParam, UsageQuery, UsageResponse } from "./model";

const DESCRIPTION =
  "Per day (UTC): storage as measured each hour (the day keeps its last measurement), seconds of video transcoded, seconds played and views. `totals` adds up the period, storage in byte-days. This month so far by default.";

/** What the organization used (MKT-20), for its owners and admins and its API keys. */
export const organizationUsageController = new Elysia({
  prefix: "/organization/usage",
  name: "organization-usage-controller",
})
  .use(accessControl)
  .guard({ principal: true })
  .get(
    "/",
    async function getOrganizationUsage({ principal, query, status }) {
      const period = usagePeriod(query);
      if (!period.ok) return status(400, { error: period.error });
      return organizationUsage(principal.orgId, period.period, period.days);
    },
    {
      requireManager: true,
      detail: operation("Organization", "Get the organization's usage", { description: DESCRIPTION }),
      query: UsageQuery,
      response: { 200: UsageResponse, 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse },
    },
  );

/** Any organization's usage, for the instance's administrators, to bill or watch each one (MKT-20). */
export const adminOrganizationUsageController = new Elysia({
  prefix: "/admin/organizations/:id/usage",
  name: "admin-organization-usage-controller",
})
  .use(sessionAccess)
  .guard({ instanceAdmin: true, params: OrgIdParam })
  .get(
    "/",
    async function getAnyOrganizationUsage({ params, query, status }) {
      const period = usagePeriod(query);
      if (!period.ok) return status(400, { error: period.error });
      if (!(await organizationExists(params.id))) return status(404, { error: "Organization not found" });
      return organizationUsage(params.id, period.period, period.days);
    },
    {
      detail: operation("Admin", "Get an organization's usage", { auth: "session", description: DESCRIPTION }),
      query: UsageQuery,
      response: {
        200: UsageResponse,
        400: ErrorResponse,
        401: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
      },
    },
  );
