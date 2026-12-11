import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { AnalyticsWindow } from "#app/features/analytics/api/analytics";
import { ErrorState } from "#app/components/error-state";
import { videoAnalyticsQueryOptions } from "#app/features/analytics/api/analytics";
import { AnalyticsReportView } from "#app/features/analytics/components/analytics-report";
import { WindowSelect } from "#app/features/analytics/components/window-select";

/** A video's views, viewers, watch time and completion, on its page (MKT-01). */
export function VideoAnalyticsCard({ orgId, videoId }: { orgId: string; videoId: string }) {
  const [days, setDays] = useState<AnalyticsWindow>(30);
  const report = useQuery(videoAnalyticsQueryOptions(orgId, videoId, days));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Analytics</CardTitle>
        <CardDescription>What players reported. Plays in the dashboard are not counted.</CardDescription>
        <CardAction>
          <WindowSelect id={`analytics-window-${videoId}`} value={days} onChange={setDays} />
        </CardAction>
      </CardHeader>
      <CardContent>
        {report.isPending ? <Skeleton className="h-48 w-full" /> : null}
        {report.isError ? (
          <ErrorState
            title="Could not load the analytics"
            error={report.error}
            onRetry={() => {
              void report.refetch();
            }}
          />
        ) : null}
        {report.data ? <AnalyticsReportView report={report.data} /> : null}
      </CardContent>
    </Card>
  );
}
