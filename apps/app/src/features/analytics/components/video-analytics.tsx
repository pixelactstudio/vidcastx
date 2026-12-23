import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { VideoAnalyticsReport } from "#app/features/analytics/api/analytics";
import { AreaChart } from "#app/components/area-chart";
import { ErrorState } from "#app/components/error-state";
import { videoAnalyticsQueryOptions } from "#app/features/analytics/api/analytics";
import { AnalyticsSummary } from "#app/features/analytics/components/analytics-summary";
import { AnnotationsButton } from "#app/features/analytics/components/annotations-button";
import { BreakdownCards } from "#app/features/analytics/components/breakdown-cards";
import { RangeControl } from "#app/features/analytics/components/range-control";
import { ViewsChartCard } from "#app/features/analytics/components/views-chart-card";
import { dayKey, formatRate } from "#app/features/analytics/utils/analytics-format";
import { DEFAULT_RANGE } from "#app/features/analytics/utils/analytics-range";
import { downloadDaily } from "#app/features/analytics/utils/export-daily";
import { chapterMarkers, retentionPoints } from "#app/features/analytics/utils/retention";
import { useActiveOrg } from "#app/features/organizations";
import { formatDate, formatDuration } from "#app/lib/format";

const QUARTERS = [0, 0.25, 0.5, 0.75, 1];

interface VideoAnalyticsProps {
  videoId: string;
  title: string;
  /** Seconds. */
  duration: number | null;
  chapters: readonly { start: number; title: string }[];
  /** Whoever may edit the video may note things on its chart. */
  canAnnotate: boolean;
}

function RetentionCard({
  retention,
  duration,
  chapters,
}: { retention: VideoAnalyticsReport["retention"] } & Pick<VideoAnalyticsProps, "duration" | "chapters">) {
  const seconds = duration ?? 0;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Audience retention</CardTitle>
        <CardDescription>Share of viewers still watching at each moment. Chapter starts marked.</CardDescription>
      </CardHeader>
      <CardContent>
        {retention.length === 0 ? (
          <p className="text-muted-foreground text-sm">Nobody has watched in this period yet.</p>
        ) : (
          <AreaChart
            label="Audience retention"
            points={retentionPoints(retention, seconds, chapters)}
            ticks={QUARTERS}
            formatTick={formatRate}
            axis={QUARTERS.map((part) => formatDuration(seconds * part))}
            markers={chapterMarkers(chapters, seconds)}
          />
        )}
      </CardContent>
    </Card>
  );
}

/** A video's views, viewers, watch time and completion, and how long people stay (MKT-01). */
export function VideoAnalytics({ videoId, title, duration, chapters, canAnnotate }: VideoAnalyticsProps) {
  const { id: orgId } = useActiveOrg();
  const [range, setRange] = useState(DEFAULT_RANGE);
  const report = useQuery(videoAnalyticsQueryOptions(orgId, videoId, range));
  const data = report.data;
  const [first, last] = [data?.daily[0], data?.daily.at(-1)];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <RangeControl value={range} onChange={setRange} />
        {first && last ? (
          <span className="text-muted-foreground text-sm">
            {formatDate(dayKey(first.day))} – {formatDate(dayKey(last.day))}
          </span>
        ) : null}
        <div className="ml-auto flex items-center gap-3">
          <span className="text-muted-foreground hidden text-xs xl:inline">
            Plays in the dashboard are not counted. Days are in UTC.
          </span>
          <Button
            variant="outline"
            disabled={!data}
            onClick={() => {
              if (data) downloadDaily(title, data.daily);
            }}
          >
            <Download01 />
            Export CSV
          </Button>
        </div>
      </div>
      {report.isPending ? <Skeleton className="h-96 w-full rounded-xl" /> : null}
      {report.isError ? (
        <ErrorState
          title="Could not load the analytics"
          error={report.error}
          onRetry={() => {
            void report.refetch();
          }}
        />
      ) : null}
      {data ? (
        <>
          <AnalyticsSummary report={data} />
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22.5rem]">
            <div className="flex min-w-0 flex-col gap-6">
              <ViewsChartCard
                report={data}
                description="Daily views, all playback IDs and embeds."
                action={
                  canAnnotate && last ? (
                    <AnnotationsButton annotations={data.annotations} videoId={videoId} today={dayKey(last.day)} />
                  ) : null
                }
              />
              <RetentionCard retention={data.retention} duration={duration} chapters={chapters} />
            </div>
            <div className="flex min-w-0 flex-col gap-6">
              <BreakdownCards
                report={data}
                sitesTitle="Where people watch"
                sitesDescription="Top sites that sent or embedded this video."
              />
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
