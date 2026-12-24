import { MAX_ANALYTICS_DAYS } from "@server/analytics/report";
import { t } from "elysia";

export { CodedErrorResponse as ErrorResponse } from "@server/lib/refusal";

export const AnalyticsQuery = t.Object({
  days: t.Optional(
    t.Integer({
      minimum: 1,
      maximum: MAX_ANALYTICS_DAYS,
      default: 30,
      description: "How many days back, today (UTC) included. 30 by default.",
    }),
  ),
  range: t.Optional(t.Literal("all", { description: "Everything since the first counted view, instead of `days`." })),
});

const Counts = {
  views: t.Integer(),
  uniqueViewers: t.Integer({ description: "Viewers counted once per video and day, added up over the days." }),
  watchSeconds: t.Integer({ description: "Seconds of video played; seeks are not counted." }),
  completions: t.Integer({ description: "Plays that reached the end." }),
};

const Totals = t.Object({
  ...Counts,
  completionRate: t.Number({ description: "Completions per view, 0 to 1." }),
});

const Device = t.Union([
  t.Literal("desktop"),
  t.Literal("mobile"),
  t.Literal("tablet"),
  t.Literal("tv"),
  t.Literal("other"),
]);

export const AnnotationResponse = t.Object({
  id: t.String(),
  day: t.String({ description: "`YYYY-MM-DD` (UTC)." }),
  label: t.String(),
  videoId: t.Nullable(t.String({ description: "Null: a note of the whole organization" })),
});

export const CreateAnnotationBody = t.Object({
  day: t.String({ format: "date", description: "The day it is about, `YYYY-MM-DD` (UTC)." }),
  label: t.String({ minLength: 1, maxLength: 80, description: "What happened, e.g. `Newsletter send`" }),
  videoId: t.Optional(
    t.String({ pattern: "^vid_", description: "Only on this video's charts; leave out for every chart" }),
  ),
});

export const AnnotationParams = t.Object({ annotationId: t.String({ pattern: "^ann_" }) });

export const DeletedAnnotationResponse = t.Object({ status: t.Literal("deleted") });

const analyticsFields = {
  days: t.Integer(),
  from: t.String({ description: "The first day counted, `YYYY-MM-DD` (UTC)." }),
  totals: Totals,
  previousTotals: t.Nullable(
    t.Object(
      { ...Counts, completionRate: t.Number({ description: "Completions per view, 0 to 1." }) },
      { description: "The same over the `days` days before, to compare with; null for `range=all`." },
    ),
  ),
  countries: t.Array(
    t.Object({ country: t.String({ description: "ISO 3166-1 alpha-2, e.g. `PT`" }), views: t.Integer() }),
    {
      description:
        "The 10 countries with the most views. Empty unless the server's proxy names the viewer's country (`CLIENT_COUNTRY_HEADER`).",
    },
  ),
  annotations: t.Array(AnnotationResponse, { description: "Notes on days of the chart, oldest first" }),
  daily: t.Array(t.Object({ day: t.String({ description: "`YYYY-MM-DD` (UTC)." }), ...Counts })),
  devices: t.Array(t.Object({ device: Device, views: t.Integer(), watchSeconds: t.Integer() })),
  referrers: t.Array(
    t.Object({
      referrer: t.Nullable(t.String({ description: "Host name; null for none (direct, or not sent)." })),
      views: t.Integer(),
      watchSeconds: t.Integer(),
    }),
  ),
};

export const VideoAnalyticsResponse = t.Object({
  ...analyticsFields,
  retention: t.Array(
    t.Object({
      watching: t.Number({ description: "Share of the audience playing this part, 0 to 1" }),
      rewatched: t.Number({ description: "Share of the audience that played it more than once, 0 to 1" }),
    }),
    { description: "The video in 100 equal parts, in order; empty before any playing was measured" },
  ),
});

export const OrganizationAnalyticsResponse = t.Object({
  ...analyticsFields,
  topVideos: t.Array(
    t.Object({
      videoId: t.String(),
      title: t.String(),
      duration: t.Nullable(t.Number({ description: "Seconds" })),
      thumbnailUrl: t.Nullable(t.String({ description: "The poster; a signed video's address expires after an hour" })),
      ...Totals.properties,
    }),
  ),
});
