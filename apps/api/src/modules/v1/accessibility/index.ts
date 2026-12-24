import { accessControl } from "@server/auth";
import { operation } from "@server/openapi/operation";
import { Elysia, t } from "elysia";

import { toCsv } from "./csv";
import { ACCESSIBILITY_PAGE_SIZE, AccessibilityService } from "./service";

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
      views: t.Integer({ minimum: 0 }),
      languages: t.Integer({ minimum: 0, description: "Caption languages, forced tracks aside" }),
    }),
  ),
});

const AccessibilityVideoQuery = t.Object({
  filter: t.Optional(
    t.Union(
      [
        t.Literal("attention"),
        t.Literal("unreviewed"),
        t.Literal("no-captions"),
        t.Literal("audio-description-not-stated"),
        t.Literal("all"),
      ],
      { description: "`attention` (not complete) by default; `unreviewed`: captions no person has checked" },
    ),
  ),
  sort: t.Optional(
    t.Union([t.Literal("newest"), t.Literal("views")], {
      description: "`newest` by default; `views`: most viewed first",
    }),
  ),
  page: t.Optional(t.Numeric({ minimum: 1, default: 1 })),
  limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100, default: 25 })),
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
      return AccessibilityService.counts(principal);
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
      return AccessibilityService.list(principal, {
        filter: query.filter ?? "attention",
        sort: query.sort ?? "newest",
        page: query.page ?? 1,
        limit: query.limit ?? ACCESSIBILITY_PAGE_SIZE,
      });
    },
    {
      detail: operation("Accessibility", "List ready videos by accessibility", {
        description:
          "Newest or most viewed first, 25 a page by default. Someone limited to some folders gets the videos of those folders, here and in the report.",
      }),
      query: AccessibilityVideoQuery,
      response: { 200: AccessibilityVideoList },
    },
  )

  .get(
    "/report.csv",
    async function exportAccessibilityReport({ principal }) {
      const rows = await AccessibilityService.rows(principal);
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
