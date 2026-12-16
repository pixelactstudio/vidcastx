import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import { Card, CardContent, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { AnalyticsWindow, OrganizationAnalytics } from "#app/features/analytics/api/analytics";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { organizationAnalyticsQueryOptions } from "#app/features/analytics/api/analytics";
import { AnalyticsReportView } from "#app/features/analytics/components/analytics-report";
import { WindowSelect } from "#app/features/analytics/components/window-select";
import { formatCount, formatRate, formatWatchTime } from "#app/features/analytics/utils/analytics-format";
import { useActiveOrg } from "#app/features/organizations";

function TopVideos({ videos }: { videos: OrganizationAnalytics["topVideos"] }) {
  if (videos.length === 0) return <p className="text-muted-foreground text-sm">No video was watched in this period.</p>;
  return (
    <ol aria-label="Most viewed videos" className="flex flex-col divide-y">
      {videos.map((video) => (
        <li key={video.videoId} className="flex items-center justify-between gap-3 py-2 text-sm">
          <Link to="/videos/$videoId" params={{ videoId: video.videoId }} className="truncate hover:underline">
            {video.title}
          </Link>
          <span className="text-muted-foreground shrink-0 tabular-nums">
            {formatCount(video.views)} views · {formatWatchTime(video.watchSeconds)} ·{" "}
            {formatRate(video.completionRate)} completed
          </span>
        </li>
      ))}
    </ol>
  );
}

/** The organization's viewer analytics (MKT-01): totals, days, devices, sites and its most viewed videos. */
export function AnalyticsPage({
  days,
  onDaysChange,
}: {
  days: AnalyticsWindow;
  onDaysChange: (days: AnalyticsWindow) => void;
}) {
  const { id: orgId } = useActiveOrg();
  const report = useQuery(organizationAnalyticsQueryOptions(orgId, days));

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <PageHeader
        title="Analytics"
        description="Views, viewers and watch time from every player: the watch page, embeds and your own sites. No address, viewer ID or location is kept."
        actions={<WindowSelect id="analytics-window" value={days} onChange={onDaysChange} />}
      />
      {report.isPending ? <Skeleton className="h-64 w-full" /> : null}
      {report.isError ? (
        <ErrorState
          title="Could not load the analytics"
          error={report.error}
          onRetry={() => {
            void report.refetch();
          }}
        />
      ) : null}
      {report.data ? (
        <>
          <Card>
            <CardContent>
              <AnalyticsReportView report={report.data} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Most viewed videos</CardTitle>
            </CardHeader>
            <CardContent>
              <TopVideos videos={report.data.topVideos} />
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  );
}
