import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Download } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Progress } from "@vidcastx/ui/components/progress";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { AccessibilityReport } from "#app/features/accessibility/api/accessibility-queries";
import type { AccessFilter } from "#app/features/library";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import {
  accessibilityReportQueryOptions,
  useExportAccessibility,
} from "#app/features/accessibility/api/accessibility-queries";
import { percentOf } from "#app/features/accessibility/utils/report-share";
import { useActiveOrg } from "#app/features/organizations";

function Tile({ label, value, total, access }: { label: string; value: number; total: number; access?: AccessFilter }) {
  const body = (
    <>
      <span className="text-muted-foreground text-sm">{label}</span>
      <span className="text-2xl font-semibold tabular-nums">{value}</span>
      <span className="text-muted-foreground text-sm tabular-nums">{percentOf(value, total)}% of ready videos</span>
    </>
  );
  const className = "flex flex-col gap-1 border p-3 rounded-lg";
  return access ? (
    <Link to="/videos" search={{ access }} className={`${className} hover:bg-muted/40`}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}

function ReportBody({ report }: { report: AccessibilityReport }) {
  const share = percentOf(report.complete, report.total);
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>
            {report.complete} of {report.total} ready videos are accessible
          </CardTitle>
          <CardDescription>
            Accessible means captions a person reviewed and a stated audio description: what WCAG 2.2 AA asks of
            recorded video.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <Progress value={share} aria-label="Share of accessible videos" />
          <Link
            to="/videos"
            search={{ access: "incomplete" }}
            className="self-start text-sm underline-offset-4 hover:underline"
          >
            See the videos that are not yet accessible
          </Link>
        </CardContent>
      </Card>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Tile label="Reviewed captions" value={report.captions.reviewed} total={report.total} />
        <Tile
          label="Generated captions, not reviewed"
          value={report.captions.auto}
          total={report.total}
          access="unreviewed-captions"
        />
        <Tile label="No captions" value={report.captions.none} total={report.total} access="no-captions" />
        <Tile label="Transcript" value={report.transcript} total={report.total} />
        <Tile label="Audio description stated" value={report.audioDescriptionStated} total={report.total} />
      </div>
    </>
  );
}

/** The organization's accessibility report and its CSV export (MKT-11). */
export function AccessibilityPage() {
  const { id: orgId } = useActiveOrg();
  const report = useQuery(accessibilityReportQueryOptions(orgId));
  const exportCsv = useExportAccessibility();

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Accessibility"
        description="Captions, transcripts and audio description across the organization's ready videos."
        actions={
          <Button
            variant="outline"
            disabled={exportCsv.isPending}
            onClick={() => {
              exportCsv.mutate();
            }}
          >
            <Download />
            Export CSV
          </Button>
        }
      />
      {report.isPending ? <Skeleton className="h-48 w-full" /> : null}
      {report.isError ? (
        <ErrorState
          title="Could not load the report"
          error={report.error}
          onRetry={() => {
            void report.refetch();
          }}
        />
      ) : null}
      {report.data ? <ReportBody report={report.data} /> : null}
    </div>
  );
}
