import { t } from "elysia";

import { ABUSE_REASONS, ABUSE_REPORT_STATUSES } from "@vidcastx/database/schema/abuse-report-schema";

export const AbuseReason = t.UnionEnum(ABUSE_REASONS, {
  description:
    "`sexual_content`, `child_safety`, `violence`, `harassment`, `hate`, `copyright`, `privacy`, `spam` or `other`",
});

export const FileReportBody = t.Object({
  reason: AbuseReason,
  details: t.Optional(t.String({ maxLength: 2000, description: "What is wrong, in the viewer's words" })),
  email: t.Optional(
    t.String({
      format: "email",
      maxLength: 254,
      description: "How to reach the reporter (a copyright notice needs it)",
    }),
  ),
});

export const FileReportResponse = t.Object({
  received: t.Literal(true, { description: "Always true: a repeated report is accepted and dropped" }),
});

export const ReportResponse = t.Object({
  id: t.String(),
  reason: AbuseReason,
  details: t.Nullable(t.String()),
  reporterEmail: t.Nullable(t.String()),
  status: t.UnionEnum(ABUSE_REPORT_STATUSES),
  resolution: t.Nullable(t.String()),
  resolvedBy: t.Nullable(t.String({ description: "User who resolved it; null for an API key" })),
  resolvedByName: t.Nullable(t.String({ description: "Their name; null for an API key or a deleted account" })),
  resolvedAt: t.Nullable(t.Date()),
  createdAt: t.Date(),
  video: t.Object({
    id: t.String(),
    title: t.String(),
    playbackId: t.String(),
    visibility: t.Union([t.Literal("public"), t.Literal("private")]),
    takenDown: t.Boolean(),
    thumbnailUrl: t.Nullable(t.String({ description: "The video's poster" })),
    duration: t.Nullable(t.Integer({ description: "Seconds" })),
    views: t.Integer({ minimum: 0 }),
  }),
});

export const ReportDetailResponse = t.Composite([
  ReportResponse,
  t.Object({ otherReports: t.Integer({ minimum: 0, description: "Other reports of the same video, in any state" }) }),
]);

export const ReportListQuery = t.Object({
  // Literals, not t.UnionEnum: in a query Elysia fills an enum's first value in as a default (`open`).
  status: t.Optional(
    t.Union([t.Literal("open"), t.Literal("dismissed"), t.Literal("actioned")], {
      description: "Only reports in this state; every report without it",
    }),
  ),
  page: t.Optional(t.Numeric({ minimum: 1, description: "Page of the newest 200 reports; all of them without it" })),
  limit: t.Optional(t.Numeric({ minimum: 1, maximum: 50, description: "Reports per page, 25 by default" })),
});

export const ReportListResponse = t.Object({
  open: t.Integer({ minimum: 0, description: "Open reports in the organization" }),
  reports: t.Array(ReportResponse, { description: "Newest first, at most 200" }),
  total: t.Integer({ minimum: 0, description: "Reports the pages go through: those that match, at most 200" }),
  more: t.Boolean({ description: "Older reports match beyond the newest 200" }),
});

export const ResolveReportBody = t.Object({
  status: t.Union([t.Literal("dismissed"), t.Literal("actioned"), t.Literal("open")], {
    description: "`dismissed`: nothing to do. `actioned`: dealt with. `open`: reopen it",
  }),
  resolution: t.Optional(t.String({ maxLength: 2000, description: "A note on what was decided" })),
  takeDown: t.Optional(
    t.Boolean({ description: "With `actioned`: take the video down as well (it stops playing everywhere)" }),
  ),
});

export const TakedownBody = t.Object({
  reason: t.String({ minLength: 1, maxLength: 2000, description: "Why: shown to the team, never to viewers" }),
});

export const ReportIdParam = t.Object({ id: t.String({ pattern: "^rpt_" }) });
export const ErrorResponse = t.Object({ error: t.String() });
