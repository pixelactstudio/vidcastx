import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Check, Flag, MessageSquare, ShieldAlert } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { SegmentedControl } from "@vidcastx/ui/sdk/segmented-control";

import type { AbuseReport, ReportFilter } from "#app/features/abuse-reports/api/report-queries";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { RelativeDate } from "#app/components/relative-date";
import { RestrictedState } from "#app/components/restricted-state";
import {
  REPORT_FILTER_LABELS,
  REPORT_FILTERS,
  reportsQueryOptions,
  useResolveReport,
} from "#app/features/abuse-reports/api/report-queries";
import { useActiveOrg, useCanManage } from "#app/features/organizations";
import { ABUSE_REASON_LABELS } from "#app/lib/abuse-reasons";

const STATUS_VARIANT = { open: "warning", actioned: "success", dismissed: "outline" } as const;

function ReportActions({ report }: { report: AbuseReport }) {
  const resolve = useResolveReport();
  const [confirmingTakedown, setConfirmingTakedown] = useState(false);
  const run = (status: "dismissed" | "actioned" | "open") => {
    resolve.mutate({ reportId: report.id, body: { status } });
  };

  if (report.status !== "open") {
    return (
      <Button
        variant="outline"
        disabled={resolve.isPending}
        onClick={() => {
          run("open");
        }}
      >
        Reopen
      </Button>
    );
  }
  return (
    <>
      <Button
        variant="outline"
        disabled={resolve.isPending}
        onClick={() => {
          run("dismissed");
        }}
      >
        Dismiss
      </Button>
      <Button
        variant="outline"
        disabled={resolve.isPending}
        onClick={() => {
          run("actioned");
        }}
      >
        <Check />
        Mark dealt with
      </Button>
      {report.video.takenDown ? null : (
        <Button
          variant="destructive"
          disabled={resolve.isPending}
          onClick={() => {
            setConfirmingTakedown(true);
          }}
        >
          <Flag />
          Take down
        </Button>
      )}
      <ConfirmDialog
        open={confirmingTakedown}
        onOpenChange={setConfirmingTakedown}
        icon={ShieldAlert}
        title={`Take ${report.video.title} down?`}
        description="It stops playing everywhere: the watch page, embeds and playlists. Every open report on it is marked dealt with. You can reinstate it from its page."
        confirmLabel="Take down"
        destructive
        pending={resolve.isPending}
        onConfirm={() => {
          resolve.mutate(
            {
              reportId: report.id,
              body: { status: "actioned", takeDown: true, resolution: ABUSE_REASON_LABELS[report.reason] },
            },
            {
              onSuccess: () => {
                setConfirmingTakedown(false);
              },
            },
          );
        }}
      />
    </>
  );
}

function ReportCard({ report }: { report: AbuseReport }) {
  return (
    <li
      aria-label={report.video.title}
      className="bg-card flex flex-col gap-4 rounded-xl border p-5 shadow-xs sm:flex-row"
    >
      <div className="bg-media-placeholder aspect-video w-full shrink-0 self-start overflow-hidden rounded-lg sm:w-48">
        {report.video.thumbnailUrl ? (
          <img src={report.video.thumbnailUrl} alt="" className="size-full object-cover" />
        ) : null}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex items-start justify-between gap-3">
          <h2 className="truncate font-semibold">{report.video.title}</h2>
          <div className="flex shrink-0 gap-2">
            {report.video.takenDown ? <Badge variant="destructive">Taken down</Badge> : null}
            <Badge variant={STATUS_VARIANT[report.status]}>{REPORT_FILTER_LABELS[report.status]}</Badge>
          </div>
        </div>
        <p className="text-muted-foreground flex flex-wrap items-center gap-2 text-sm">
          <Badge variant="outline">{ABUSE_REASON_LABELS[report.reason]}</Badge>
          <span>
            Received <RelativeDate value={report.createdAt} />
          </span>
          {report.reporterEmail ? <span>· from {report.reporterEmail}</span> : null}
        </p>
        <p className="bg-secondary flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm break-words">
          <MessageSquare aria-hidden className="text-muted-foreground mt-0.5 size-4 shrink-0" />
          {report.details ?? <span className="text-muted-foreground">No details</span>}
        </p>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/videos/$videoId"
            params={{ videoId: report.video.id }}
            className="inline-flex items-center gap-1.5 text-sm font-semibold underline-offset-4 hover:underline"
          >
            Open video
            <ArrowUpRight className="size-4" />
          </Link>
          <div className="flex flex-wrap gap-2">
            <ReportActions report={report} />
          </div>
        </div>
      </div>
    </li>
  );
}

function ReportsQueue() {
  const { id: orgId } = useActiveOrg();
  const [filter, setFilter] = useState<ReportFilter>("open");
  const reports = useQuery(reportsQueryOptions(orgId, filter));
  const open = reports.data?.open;
  const options = REPORT_FILTERS.map((value) => ({
    value,
    label:
      value === "open" && open !== undefined
        ? `${REPORT_FILTER_LABELS[value]} · ${String(open)}`
        : REPORT_FILTER_LABELS[value],
  }));

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl aria-label="Status" value={filter} onValueChange={setFilter} options={options} />
        <span className="text-muted-foreground text-sm">Viewers report videos from the watch page and the embed.</span>
      </div>
      {reports.isPending ? <Skeleton className="h-32 w-full" /> : null}
      {reports.isError ? (
        <ErrorState
          title="Could not load the reports"
          error={reports.error}
          onRetry={() => {
            void reports.refetch();
          }}
        />
      ) : null}
      {reports.data?.reports.length === 0 ? (
        <EmptyState
          icon={Flag}
          title={filter === "open" ? "No open reports" : "No reports here"}
          description="Reports filed by viewers show up here."
        />
      ) : null}
      {reports.data && reports.data.reports.length > 0 ? (
        <ul aria-label="Reports" className="flex flex-col gap-6">
          {reports.data.reports.map((report) => (
            <ReportCard key={report.id} report={report} />
          ))}
        </ul>
      ) : null}
    </>
  );
}

/** What viewers reported, and taking videos down (MKT-36). Owners and admins only. */
export function ReportsPage() {
  const canManage = useCanManage();
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Reports"
        description="Videos viewers reported from public pages. Dismiss a report, mark it dealt with, or take the video down."
      />
      {canManage ? <ReportsQueue /> : <RestrictedState what="abuse reports" />}
    </div>
  );
}
