import { MAX_ANALYTICS_DAYS } from "@server/analytics/report";
import { t } from "elysia";

export const ErrorResponse = t.Object({ error: t.String() });

export const AnalyticsQuery = t.Object({
  days: t.Optional(
    t.Integer({
      minimum: 1,
      maximum: MAX_ANALYTICS_DAYS,
      default: 30,
      description: "How many days back, today (UTC) included. 30 by default.",
    }),
  ),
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

const analyticsFields = {
  days: t.Integer(),
  from: t.String({ description: "The first day counted, `YYYY-MM-DD` (UTC)." }),
  totals: Totals,
  previousTotals: t.Object(
    { ...Counts, completionRate: t.Number({ description: "Completions per view, 0 to 1." }) },
    { description: "The same over the `days` days before, to compare with." },
  ),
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

export const VideoAnalyticsResponse = t.Object(analyticsFields);

export const OrganizationAnalyticsResponse = t.Object({
  ...analyticsFields,
  topVideos: t.Array(t.Object({ videoId: t.String(), title: t.String(), ...Totals.properties })),
});
