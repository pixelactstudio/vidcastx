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
  resolvedAt: t.Nullable(t.Date()),
  createdAt: t.Date(),
  video: t.Object({
    id: t.String(),
    title: t.String(),
    playbackId: t.String(),
    visibility: t.Union([t.Literal("public"), t.Literal("private")]),
    takenDown: t.Boolean(),
    thumbnailUrl: t.Nullable(t.String({ description: "The video's poster" })),
  }),
});

export const ReportListQuery = t.Object({
  status: t.Optional(t.UnionEnum(ABUSE_REPORT_STATUSES, { description: "Only reports in this state" })),
});

export const ReportListResponse = t.Object({
  open: t.Integer({ minimum: 0, description: "Open reports in the organization" }),
  reports: t.Array(ReportResponse, { description: "Newest first, at most 200" }),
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
