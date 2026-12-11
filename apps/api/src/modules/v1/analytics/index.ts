import { organizationAnalytics } from "@server/analytics/report";
import { accessControl } from "@server/auth";
import { operation } from "@server/openapi/operation";
import { Elysia } from "elysia";

import { AnalyticsQuery, ErrorResponse, OrganizationAnalyticsResponse } from "./model";

/**
 * The organization's viewer analytics (MKT-01): views, watch time, viewers
 * and completions by day, device and referring site, and its most watched
 * videos. Every member who sees the whole library can read them.
 */
export const organizationAnalyticsController = new Elysia({
  prefix: "/organization/analytics",
  name: "organization-analytics-controller",
})
  .use(accessControl)
  // The most watched videos name videos from every folder.
  .guard({ principal: true, requireFullLibrary: true })
  .get(
    "/",
    async function getOrganizationAnalytics({ principal, query }) {
      return organizationAnalytics(principal.orgId, query.days ?? 30);
    },
    {
      detail: operation("Organization", "Get the organization's viewer analytics", {
        description:
          "Totals, one entry per day (zeros included), devices, the top 10 referring sites and the 10 most viewed videos over the last `days` days (UTC). Numbers trail the players by up to 10 seconds. No address, viewer ID or country is kept.",
      }),
      query: AnalyticsQuery,
      response: { 200: OrganizationAnalyticsResponse, 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse },
    },
  );
