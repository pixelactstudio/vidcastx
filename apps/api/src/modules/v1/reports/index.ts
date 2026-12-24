import { accessControl } from "@server/auth";
import { operation } from "@server/openapi/operation";
import { Elysia } from "elysia";

import {
  ErrorResponse,
  ReportDetailResponse,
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
      const [open, listed] = await Promise.all([
        ReportService.count(principal.orgId, "open"),
        ReportService.list(principal.orgId, { status: query.status, page: query.page, limit: query.limit ?? 25 }),
      ]);
      return { open, ...listed };
    },
    {
      detail: operation("Abuse Reports", "List abuse reports", {
        description:
          "Reports viewers filed from watch pages and embeds, newest first: the newest 200, or one page of them with `page`. Needs an owner or admin role (API keys qualify).",
      }),
      requireManager: true,
      query: ReportListQuery,
      response: { 200: ReportListResponse, 403: ErrorResponse },
    },
  )

  .get(
    "/:id",
    async function getReport({ principal, params, status }) {
      return (await ReportService.detail(params.id, principal.orgId)) ?? status(404, { error: "Report not found" });
    },
    {
      requireManager: true,
      params: ReportIdParam,
      detail: operation("Abuse Reports", "Get an abuse report", {
        description:
          "The report, who decided it and why, and how many other reports its video has. Needs an owner or admin role (API keys qualify).",
      }),
      response: { 200: ReportDetailResponse, 403: ErrorResponse, 404: ErrorResponse },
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
