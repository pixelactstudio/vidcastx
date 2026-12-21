import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Download } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent } from "@vidcastx/ui/components/card";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { AccessibilityReport } from "#app/features/accessibility/api/accessibility-queries";
import type { AccessFilter } from "#app/features/library";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import {
  accessibilityReportQueryOptions,
  useExportAccessibility,
} from "#app/features/accessibility/api/accessibility-queries";
import { AccessibilityVideos } from "#app/features/accessibility/components/accessibility-videos";
import { percentOf } from "#app/features/accessibility/utils/report-share";
import { useActiveOrg } from "#app/features/organizations";

function LegendEntry({
  dot,
  label,
  value,
  access,
}: {
  dot: string;
  label: string;
  value: number;
  access?: AccessFilter;
}) {
  const body = (
    <>
      <span aria-hidden className={`size-2.5 rounded-sm ${dot}`} />
      {label} <span className="font-semibold tabular-nums">{value}</span>
    </>
  );
  const className = "flex items-center gap-2 text-sm";
  return access ? (
    <Link to="/videos" search={{ access }} className={`${className} underline-offset-4 hover:underline`}>
      {body}
    </Link>
  ) : (
    <span className={className}>{body}</span>
  );
}

const CAPTION_SHARES = [
  { key: "reviewed", label: "Reviewed captions", color: "bg-chart-1", access: undefined },
  { key: "auto", label: "Generated captions, not reviewed", color: "bg-chart-3", access: "unreviewed-captions" },
  { key: "none", label: "No captions", color: "bg-muted", access: "no-captions" },
] as const;

function ReportSummary({ report }: { report: AccessibilityReport }) {
  const share = percentOf(report.complete, report.total);
  return (
    <Card>
      <CardContent className="grid gap-6 md:grid-cols-[13rem_minmax(0,1fr)]">
        <div className="flex flex-col gap-1">
          <p className="text-muted-foreground text-sm">Share of accessible videos</p>
          <p className="text-4xl font-semibold tabular-nums">{share}%</p>
          <p className="text-muted-foreground text-sm">
            {report.complete} of {report.total} ready videos have reviewed captions and a stated audio description, what
            WCAG 2.2 AA asks of recorded video.
          </p>
        </div>
        <div className="flex flex-col gap-3">
          <div aria-hidden className="bg-muted flex h-3 gap-0.5 overflow-hidden rounded-full">
            {CAPTION_SHARES.map(({ key, color }) => (
              <span
                key={key}
                className={color}
                style={{ width: `${String(percentOf(report.captions[key], report.total))}%` }}
              />
            ))}
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {CAPTION_SHARES.map(({ key, label, color, access }) => (
              <LegendEntry
                key={key}
                dot={color}
                label={label}
                value={report.captions[key]}
                access={access}
              />
            ))}
          </div>
          <p className="text-muted-foreground text-sm">
            Transcript{" "}
            <span className="text-foreground font-semibold tabular-nums">
              {report.transcript} of {report.total}
            </span>
            {" · "}Audio description stated{" "}
            <span className="text-foreground font-semibold tabular-nums">
              {report.audioDescriptionStated} of {report.total}
            </span>
          </p>
          <Link
            to="/videos"
            search={{ access: "incomplete" }}
            className="self-start text-sm underline-offset-4 hover:underline"
          >
            See the videos that are not yet accessible
          </Link>
        </div>
      </CardContent>
    </Card>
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
            Export report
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
      {report.data ? (
        <>
          <ReportSummary report={report.data} />
          <AccessibilityVideos report={report.data} />
        </>
      ) : null}
    </div>
  );
}
