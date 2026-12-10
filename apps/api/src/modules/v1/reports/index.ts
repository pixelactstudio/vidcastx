import { accessControl } from "@server/auth";
import { operation } from "@server/openapi/operation";
import { Elysia } from "elysia";

import {
  ErrorResponse,
  ReportIdParam,
  ReportListQuery,
  ReportListResponse,
  ReportResponse,
  ResolveReportBody,
} from "./model";
import { ReportService } from "./service";

/** Abuse reports from public pages (MKT-36): owners, admins and API keys review them. */
export const reportController = new Elysia({ prefix: "/reports", name: "report-controller" })
  .use(accessControl)
  // `requireManager` on each route, after the guard resolved the principal.
  .guard({ principal: true })

  .get(
    "/",
    async function listReports({ principal, query }) {
      const [open, reports] = await Promise.all([
        ReportService.openCount(principal.orgId),
        ReportService.list(principal.orgId, query.status),
      ]);
      return { open, reports };
    },
    {
      detail: operation("Abuse Reports", "List abuse reports", {
        description:
          "Reports viewers filed from watch pages and embeds, newest first. Needs an owner or admin role (API keys qualify).",
      }),
      requireManager: true,
      query: ReportListQuery,
      response: { 200: ReportListResponse, 403: ErrorResponse },
    },
  )

  .patch(
    "/:id",
    async function resolveReport({ principal, params, body, status }) {
      const found = await ReportService.inOrg(params.id, principal.orgId);
      if (!found) return status(404, { error: "Report not found" });
      const { video: _video, ...report } = found;
      return ReportService.resolve(principal, report, body);
    },
    {
      requireManager: true,
      params: ReportIdParam,
      detail: operation("Abuse Reports", "Resolve an abuse report", {
        description:
          "Dismiss it, mark it actioned (with `takeDown: true` the video is taken down too, see `POST /v1/videos/:id/takedown`), or reopen it.",
      }),
      body: ResolveReportBody,
      response: { 200: ReportResponse, 403: ErrorResponse, 404: ErrorResponse },
    },
  );
