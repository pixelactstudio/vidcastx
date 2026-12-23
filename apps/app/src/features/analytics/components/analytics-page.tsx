import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Download01, Film01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { OrganizationAnalytics } from "#app/features/analytics/api/analytics";
import type { AnalyticsRange } from "#app/features/analytics/utils/analytics-range";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { organizationAnalyticsQueryOptions } from "#app/features/analytics/api/analytics";
import { AnalyticsSummary } from "#app/features/analytics/components/analytics-summary";
import { AnnotationsButton } from "#app/features/analytics/components/annotations-button";
import { BreakdownCards } from "#app/features/analytics/components/breakdown-cards";
import { RangeControl } from "#app/features/analytics/components/range-control";
import { ViewsChartCard } from "#app/features/analytics/components/views-chart-card";
import { dayKey, formatRate, formatWatchTime } from "#app/features/analytics/utils/analytics-format";
import { downloadDaily } from "#app/features/analytics/utils/export-daily";
import { useActiveOrg, useCanManage } from "#app/features/organizations";
import { formatDuration, formatViews } from "#app/lib/format";

function TopVideos({ videos }: { videos: OrganizationAnalytics["topVideos"] }) {
  if (videos.length === 0) {
    return <p className="text-muted-foreground px-5 pb-5 text-sm">No video was watched in this period.</p>;
  }
  return (
    <ol aria-label="Most viewed videos" className="divide-y">
      {videos.map((video, index) => (
        <li key={video.videoId} className="hover:bg-secondary relative flex items-center gap-4 px-5 py-3">
          <span className="text-muted-foreground w-5 shrink-0 text-sm tabular-nums">{index + 1}</span>
          <span className="bg-media-placeholder text-muted-foreground relative flex aspect-video w-20 shrink-0 items-center justify-center overflow-hidden rounded-md">
            {video.thumbnailUrl ? (
              <img src={video.thumbnailUrl} alt="" loading="lazy" className="size-full object-cover" />
            ) : (
              <Film01 aria-hidden className="size-4" />
            )}
            {video.duration === null ? null : (
              <span className="bg-media-chip text-media-fg absolute right-1 bottom-1 rounded-xs px-1 font-mono text-xs">
                {formatDuration(video.duration)}
              </span>
            )}
          </span>
          <div className="min-w-0 flex-1">
            <Link
              to="/videos/$videoId"
              params={{ videoId: video.videoId }}
              className="focus-visible:after:ring-ring/40 block truncate text-sm font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-4 focus-visible:after:ring-inset"
            >
              {video.title}
            </Link>
            <p className="text-muted-foreground text-xs">
              {formatViews(video.views)} · {formatWatchTime(video.watchSeconds)} watched
            </p>
          </div>
          <div className="hidden w-32 shrink-0 flex-col gap-1.5 sm:flex">
            <span className="text-muted-foreground text-xs">{formatRate(video.completionRate)} completion</span>
            <span aria-hidden className="bg-muted h-1.5 rounded-full">
              <span
                className="bg-chart-1 block h-full rounded-full"
                style={{ width: formatRate(video.completionRate) }}
              />
            </span>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** The organization's viewer analytics (MKT-01): totals, days, devices, sites and its most viewed videos. */
export function AnalyticsPage({
  range,
  onRangeChange,
}: {
  range: AnalyticsRange;
  onRangeChange: (range: AnalyticsRange) => void;
}) {
  const { id: orgId, name } = useActiveOrg();
  const canManage = useCanManage();
  const report = useQuery(organizationAnalyticsQueryOptions(orgId, range));
  const data = report.data;
  const last = data?.daily.at(-1);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Analytics"
        description={`Views across every video in ${name}: the watch page, embeds and your own sites.`}
        actions={
          <>
            <RangeControl value={range} onChange={onRangeChange} />
            <Button
              variant="outline"
              disabled={!data}
              onClick={() => {
                if (data) downloadDaily(name, data.daily);
              }}
            >
              <Download01 />
              Export CSV
            </Button>
          </>
        }
      />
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
                description="Daily views of every video. Days are in UTC."
                action={
                  canManage && last ? (
                    <AnnotationsButton annotations={data.annotations} today={dayKey(last.day)} />
                  ) : null
                }
              />
              <Card className="pb-0">
                <CardHeader>
                  <CardTitle>Most viewed videos</CardTitle>
                </CardHeader>
                <CardContent className="px-0">
                  <TopVideos videos={data.topVideos} />
                </CardContent>
              </Card>
            </div>
            <div className="flex min-w-0 flex-col gap-6">
              <BreakdownCards report={data} sitesTitle="Referring sites" />
            </div>
          </div>
          <p className="text-muted-foreground text-sm">
            No address or viewer ID is kept, and plays in the dashboard are not counted.
          </p>
        </>
      ) : null}
    </div>
  );
}
