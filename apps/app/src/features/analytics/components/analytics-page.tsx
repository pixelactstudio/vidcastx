import { useQuery } from "@tanstack/react-query";
import { BarChart01, Download01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { SegmentedControl } from "@vidcastx/ui/sdk/segmented-control";

import type { OrganizationRange } from "#app/features/analytics/utils/analytics-range";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { organizationAnalyticsQueryOptions } from "#app/features/analytics/api/analytics";
import { OrganizationBreakdowns } from "#app/features/analytics/components/organization-breakdowns";
import { OrganizationFigures } from "#app/features/analytics/components/organization-figures";
import { OrganizationViewsCard } from "#app/features/analytics/components/organization-views-card";
import { TopVideos } from "#app/features/analytics/components/top-videos";
import { ORGANIZATION_RANGES } from "#app/features/analytics/utils/analytics-range";
import { downloadDaily } from "#app/features/analytics/utils/export-daily";
import { useActiveOrg, useCanManage } from "#app/features/organizations";

const RANGE_OPTIONS = ORGANIZATION_RANGES.map((value) => ({ value, label: `${value} days` }));

function ReportSkeleton() {
  return (
    <div role="status" aria-label="Loading the analytics" className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4 lg:gap-6">
        {ORGANIZATION_RANGES.map((range) => (
          <Skeleton key={range} className="h-30 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-70 rounded-xl" />
      <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
        <Skeleton className="h-60 rounded-xl" />
        <Skeleton className="h-60 rounded-xl" />
      </div>
    </div>
  );
}

function Report({ range }: { range: OrganizationRange }) {
  const { id: orgId, name } = useActiveOrg();
  const canManage = useCanManage();
  const report = useQuery(organizationAnalyticsQueryOptions(orgId, range));

  if (report.isPending) return <ReportSkeleton />;
  if (!report.data) {
    return (
      <ErrorState
        title="Could not load the analytics"
        error={report.error}
        description="The server did not answer. Views are still being counted."
        onRetry={() => {
          void report.refetch();
        }}
      />
    );
  }
  const data = report.data;
  return (
    <>
      <OrganizationFigures report={data} />
      <OrganizationViewsCard report={data} canAnnotate={canManage} />
      <OrganizationBreakdowns report={data} />
      <TopVideos videos={data.topVideos} />
      <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-2 text-xs">
        <p>
          Days are counted in UTC. Plays in this dashboard are not counted.{" "}
          {data.countries.length > 0
            ? "No address or viewer ID is kept."
            : "No address, viewer ID or location is kept."}
        </p>
        <Button
          variant="ghost"
          size="xs"
          className="pointer-coarse:h-11"
          onClick={() => {
            downloadDaily(name, data.daily);
          }}
        >
          <Download01 />
          Export CSV
        </Button>
      </div>
    </>
  );
}

/** The organization's viewer analytics (MKT-01): totals, days, devices, sites and its most viewed videos. */
export function AnalyticsPage({
  range,
  onRangeChange,
}: {
  range: OrganizationRange;
  onRangeChange: (range: OrganizationRange) => void;
}) {
  const { folderLimited } = useActiveOrg();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Analytics"
        description={
          <span className="max-md:hidden">
            Views, viewers and watch time from every player: the watch page, embeds and your own sites.
          </span>
        }
        actions={
          folderLimited ? null : (
            // In its own box, so a phone does not stretch it across the page.
            <div>
              <SegmentedControl
                aria-label="Period"
                value={range}
                onValueChange={onRangeChange}
                options={RANGE_OPTIONS}
              />
            </div>
          )
        }
      />
      {folderLimited ? (
        <EmptyState
          icon={BarChart01}
          title="You can see some folders only"
          description="These numbers cover the whole library. You find the numbers of a video on its own page."
        />
      ) : (
        <Report range={range} />
      )}
    </div>
  );
}
