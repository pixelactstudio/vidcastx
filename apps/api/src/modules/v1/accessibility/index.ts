import { accessControl } from "@server/auth";
import { operation } from "@server/openapi/operation";
import { Elysia, t } from "elysia";

import { toCsv } from "./csv";
import { ACCESSIBILITY_FILTERS, AccessibilityService } from "./service";

const AccessibilityReportResponse = t.Object({
  total: t.Integer({ minimum: 0, description: "Ready videos outside the trash" }),
  complete: t.Integer({ minimum: 0, description: "Videos with reviewed captions and a stated audio description" }),
  captions: t.Object(
    { none: t.Integer({ minimum: 0 }), auto: t.Integer({ minimum: 0 }), reviewed: t.Integer({ minimum: 0 }) },
    { description: "Videos by caption status" },
  ),
  transcript: t.Integer({ minimum: 0, description: "Videos with a finished transcript" }),
  audioDescriptionStated: t.Integer({ minimum: 0, description: "Videos whose audio description is stated" }),
});

const AccessibilityVideoList = t.Object({
  total: t.Integer({ minimum: 0 }),
  pageSize: t.Integer({ minimum: 1 }),
  videos: t.Array(
    t.Object({
      id: t.String(),
      title: t.String(),
      captions: t.Union([t.Literal("none"), t.Literal("auto"), t.Literal("reviewed")]),
      transcript: t.Boolean(),
      audioDescription: t.Nullable(t.Union([t.Literal("included"), t.Literal("not_needed")])),
      complete: t.Boolean(),
      thumbnailUrl: t.Nullable(t.String()),
      languages: t.Integer({ minimum: 0, description: "Caption languages, forced tracks aside" }),
    }),
  ),
});

const AccessibilityVideoQuery = t.Object({
  filter: t.Optional(t.UnionEnum(ACCESSIBILITY_FILTERS, { description: "`attention` (not complete) by default" })),
  page: t.Optional(t.Numeric({ minimum: 1, default: 1 })),
});

const CSV_HEADER = [
  "video_id",
  "title",
  "playback_id",
  "visibility",
  "captions",
  "transcript",
  "audio_description",
  "complete",
  "created_at",
] as const;

/**
 * The organization's accessibility report (MKT-11): counts for the dashboard, and every ready
 * video as CSV for compliance records. Any member may read it.
 */
export const accessibilityController = new Elysia({ prefix: "/accessibility", name: "accessibility-controller" })
  .use(accessControl)
  .guard({ principal: true })

  .get(
    "/report",
    async function getAccessibilityReport({ principal }) {
      return AccessibilityService.counts(principal.orgId);
    },
    {
      detail: operation("Accessibility", "Get the accessibility report", {
        description:
          "How many of the organization's ready videos (outside the trash) are complete: reviewed captions and a stated audio description, what WCAG 2.2 AA asks of prerecorded video. List the others with `GET /v1/videos?accessibility=incomplete` or `?captions=none`.",
      }),
      response: { 200: AccessibilityReportResponse },
    },
  )

  .get(
    "/videos",
    async function listAccessibilityVideos({ principal, query }) {
      return AccessibilityService.list(principal.orgId, query.filter ?? "attention", query.page ?? 1);
    },
    {
      detail: operation("Accessibility", "List ready videos by accessibility", {
        description: "Newest first, 25 a page.",
      }),
      query: AccessibilityVideoQuery,
      response: { 200: AccessibilityVideoList },
    },
  )

  .get(
    "/report.csv",
    async function exportAccessibilityReport({ principal }) {
      const rows = await AccessibilityService.rows(principal.orgId);
      const csv = toCsv(
        CSV_HEADER,
        rows.map((row) => [
          row.id,
          row.title,
          row.playbackId,
          row.visibility,
          row.captions,
          row.transcript,
          row.audioDescription ?? "not_stated",
          row.complete,
          row.createdAt.toISOString(),
        ]),
      );
      return new Response(csv, {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="accessibility-${new Date().toISOString().slice(0, 10)}.csv"`,
          "cache-control": "private, no-store",
        },
      });
    },
    {
      detail: operation("Accessibility", "Export the accessibility report", {
        description:
          "Every ready video (outside the trash, oldest first, at most 50,000) as CSV: its caption status, transcript, audio description and whether it is complete.",
      }),
      response: { 200: t.String({ description: "CSV, one row per video" }) },
    },
  );
