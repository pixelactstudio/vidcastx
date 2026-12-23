import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { Button } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { cn } from "@vidcastx/ui/lib/utils";
import { SegmentedControl } from "@vidcastx/ui/sdk/segmented-control";

import type { VideoAnalyticsReport } from "#app/features/analytics/api/analytics";
import type { VideoRange } from "#app/features/analytics/utils/analytics-range";
import { AreaChart } from "#app/components/area-chart";
import { ChartCard } from "#app/components/chart-card";
import { ErrorState } from "#app/components/error-state";
import { FigureTile } from "#app/components/figure-tile";
import { SectionHeading } from "#app/components/section";
import { SharesCard } from "#app/components/shares-card";
import { videoAnalyticsQueryOptions } from "#app/features/analytics/api/analytics";
import { AnnotationsButton } from "#app/features/analytics/components/annotations-button";
import { EmptyViewsChart } from "#app/features/analytics/components/empty-views-chart";
import {
  countryName,
  dayKey,
  deviceLabel,
  formatChange,
  formatCount,
  formatDay,
  formatRate,
  formatRateChange,
  formatWatchTime,
  formatWeekday,
} from "#app/features/analytics/utils/analytics-format";
import { VIDEO_RANGES } from "#app/features/analytics/utils/analytics-range";
import { downloadDaily } from "#app/features/analytics/utils/export-daily";
import { chapterMarkers, retentionPoints } from "#app/features/analytics/utils/retention";
import { topShares } from "#app/features/analytics/utils/shares";
import { useActiveOrg } from "#app/features/organizations";
import { chartTicks, spread } from "#app/lib/chart-scale";
import { formatCompact, formatDuration } from "#app/lib/format";

const QUARTERS = [0, 0.25, 0.5, 0.75, 1];
/** A video this young has nothing to show over a longer period. */
const YOUNG_MS = 8 * 86_400_000;
const RANGE_NAMES: Record<VideoRange, string> = {
  "7": "7 days",
  "30": "30 days",
  "90": "90 days",
  "365": "365 days",
  all: "All time",
};
const RANGE_OPTIONS = VIDEO_RANGES.map((value) => ({ value, label: RANGE_NAMES[value] }));

interface VideoAnalyticsProps {
  videoId: string;
  title: string;
  /** Seconds. */
  duration: number | null;
  uploadedAt: Date | string;
  chapters: readonly { start: number; title: string }[];
  /** Whoever may edit the video may note things on its chart. */
  canAnnotate: boolean;
}

function Figures({ report }: { report: VideoAnalyticsReport }) {
  const { totals, previousTotals: previous, daily } = report;
  const tiles = [
    {
      label: "Views",
      figure: formatCount(totals.views),
      change: previous && formatChange(totals.views, previous.views),
      text: `${formatCount(daily.at(-1)?.views ?? 0)} today`,
    },
    {
      label: "Unique viewers",
      figure: formatCount(totals.uniqueViewers),
      change: previous && formatChange(totals.uniqueViewers, previous.uniqueViewers),
      text: "Counted once a day",
    },
    {
      label: "Watch time",
      figure: formatWatchTime(totals.watchSeconds),
      change: previous && formatChange(totals.watchSeconds, previous.watchSeconds),
      text: totals.views > 0 ? `About ${formatWatchTime(totals.watchSeconds / totals.views)} a view` : "No plays yet",
    },
    {
      label: "Completion",
      figure: totals.views > 0 ? formatRate(totals.completionRate) : "–",
      change: previous && previous.views > 0 ? formatRateChange(totals.completionRate, previous.completionRate) : null,
      text: `${formatCount(totals.completions)} to the end`,
    },
  ];
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {tiles.map((tile) => (
        <FigureTile
          key={tile.label}
          label={tile.label}
          figure={
            <span className="flex flex-wrap items-baseline gap-x-1.5">
              {tile.figure}
              {/* Against the period before; small, so it stays beside the number in a quarter of the column. */}
              {tile.change && tile.change !== "0%" ? (
                <span
                  className={cn(
                    "text-xs font-medium",
                    tile.change.startsWith("-") ? "text-destructive" : "text-success",
                  )}
                >
                  {tile.change}
                </span>
              ) : null}
            </span>
          }
          text={tile.text}
        />
      ))}
    </div>
  );
}

function ViewsCard({
  report,
  videoId,
  canAnnotate,
}: {
  report: VideoAnalyticsReport;
  videoId: string;
  canAnnotate: boolean;
}) {
  const points = report.daily.map((day) => {
    const key = dayKey(day.day);
    const notes = report.annotations.filter((note) => dayKey(note.day) === key).map((note) => note.label);
    return {
      key,
      value: day.views,
      title: formatWeekday(day.day),
      text: `${formatCount(day.views)} ${day.views === 1 ? "view" : "views"}`,
      note: notes.length > 0 ? notes.join(" · ") : null,
      marked: notes.length > 0,
    };
  });
  const days = report.daily.map((day) => formatDay(day.day));
  const axis = days.length <= 7 ? days : spread(days, 4);
  const last = report.daily.at(-1);
  const viewed = report.daily.some((day) => day.views > 0);

  return (
    <ChartCard
      title="Views per day"
      actions={
        canAnnotate && last ? (
          // The button is taller than the title's line; the card keeps the height of one without it.
          <div className="-my-2">
            <AnnotationsButton annotations={report.annotations} videoId={videoId} today={dayKey(last.day)} />
          </div>
        ) : null
      }
    >
      {viewed ? (
        <AreaChart
          kind="bars"
          label="Views per day"
          points={points}
          ticks={chartTicks(Math.max(0, ...points.map((point) => point.value)))}
          formatTick={(value) => (value >= 10_000 ? formatCompact(value) : formatCount(value))}
          axis={axis}
        />
      ) : (
        <EmptyViewsChart label="Views per day" axis={axis} days={report.days} />
      )}
    </ChartCard>
  );
}

function RetentionCard({
  retention,
  duration,
  chapters,
}: { retention: VideoAnalyticsReport["retention"] } & Pick<VideoAnalyticsProps, "duration" | "chapters">) {
  const seconds = duration ?? 0;
  return (
    <ChartCard
      title="Audience retention"
      empty={retention.length === 0 ? "Nobody has watched in this period yet." : undefined}
    >
      <AreaChart
        label="Audience retention"
        points={retentionPoints(retention, seconds, chapters)}
        ticks={QUARTERS}
        formatTick={formatRate}
        axis={QUARTERS.map((part) => formatDuration(seconds * part))}
        markers={chapterMarkers(chapters, seconds)}
      />
    </ChartCard>
  );
}

function Breakdowns({ report }: { report: VideoAnalyticsReport }) {
  const cards = [
    {
      title: "Devices",
      rows: report.devices.map((row) => ({ label: deviceLabel(row.device), views: row.views })),
    },
    {
      title: "Referring sites",
      rows: report.referrers.map((row) => ({ label: row.referrer ?? "Direct or unknown", views: row.views })),
    },
    // Only known when the server's proxy names the country.
    ...(report.countries.length > 0
      ? [
          {
            title: "Countries",
            rows: report.countries.map((row) => ({ label: countryName(row.country), views: row.views })),
          },
        ]
      : []),
  ];
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {cards.map((card) => (
        <SharesCard
          key={card.title}
          title={card.title}
          shares={topShares(card.rows).map((row) => ({ ...row, value: formatCount(row.views) }))}
        />
      ))}
    </div>
  );
}

function SkeletonCard({ className }: { className: string }) {
  return (
    <div className={cn("border-border flex flex-col gap-3 rounded-xl border p-5", className)}>
      <Skeleton className="h-2.5 w-18" />
      <Skeleton className="h-4.5 w-24" />
    </div>
  );
}

function ReportSkeleton() {
  return (
    <div role="status" aria-label="Loading the analytics" className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {["views", "viewers", "watch-time", "completion"].map((tile) => (
          <SkeletonCard key={tile} className="h-30" />
        ))}
      </div>
      <SkeletonCard className="h-70" />
      <div className="grid gap-4 md:grid-cols-2">
        <SkeletonCard className="h-72" />
        <SkeletonCard className="h-72" />
      </div>
    </div>
  );
}

/** A video's views, viewers, watch time and completion, and how long people stay (MKT-01). */
export function VideoAnalytics(props: VideoAnalyticsProps) {
  const { videoId, title, duration, uploadedAt, chapters, canAnnotate } = props;
  const { id: orgId } = useActiveOrg();
  const [range, setRange] = useState<VideoRange>(() =>
    Date.now() - new Date(uploadedAt).getTime() < YOUNG_MS ? "7" : "30",
  );
  const report = useQuery(videoAnalyticsQueryOptions(orgId, videoId, range));
  const data = report.data;

  return (
    <div className="flex flex-col gap-4">
      <SectionHeading
        title="Analytics"
        className="max-md:[&>div:last-child]:w-full"
        actions={
          <SegmentedControl
            aria-label="Period"
            value={range}
            onValueChange={setRange}
            options={RANGE_OPTIONS}
            // Five periods are wider than a phone at the control's own padding.
            className="max-md:flex max-md:w-full max-md:*:grow max-md:*:px-1"
          />
        }
      />
      {report.isPending ? <ReportSkeleton /> : null}
      {report.isLoadingError ? (
        <ErrorState
          title="The analytics could not be loaded"
          description="The server did not answer. Nothing is lost."
          error={report.error}
          onRetry={() => {
            void report.refetch();
          }}
        />
      ) : null}
      {data ? (
        <>
          <Figures report={data} />
          <ViewsCard report={data} videoId={videoId} canAnnotate={canAnnotate} />
          <Breakdowns report={data} />
          <RetentionCard retention={data.retention} duration={duration} chapters={chapters} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-muted-foreground text-xs">
              What players reported, in days of UTC time. Plays on this page are not counted.
            </p>
            <Button
              variant="ghost"
              size="xs"
              onClick={() => {
                downloadDaily(title, data.daily);
              }}
            >
              Export CSV
            </Button>
          </div>
        </>
      ) : null}
    </div>
  );
}
