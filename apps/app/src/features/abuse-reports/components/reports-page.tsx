import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Flag, MoreHorizontal, ShieldAlert } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";
import { SegmentedControl } from "@vidcastx/ui/sdk/segmented-control";

import type { AbuseReport, ReportFilter } from "#app/features/abuse-reports/api/report-queries";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { LocalDate } from "#app/components/local-date";
import { PageHeader } from "#app/components/page-header";
import { RestrictedState } from "#app/components/restricted-state";
import {
  REPORT_FILTER_LABELS,
  REPORT_FILTERS,
  reportsQueryOptions,
  useResolveReport,
} from "#app/features/abuse-reports/api/report-queries";
import { useActiveOrg, useCanManage } from "#app/features/organizations";
import { ABUSE_REASON_LABELS } from "#app/lib/abuse-reasons";

const FILTER_OPTIONS = REPORT_FILTERS.map((value) => ({ value, label: REPORT_FILTER_LABELS[value] }));

const STATUS_VARIANT = { open: "default", actioned: "secondary", dismissed: "outline" } as const;

function ReportActions({ report }: { report: AbuseReport }) {
  const resolve = useResolveReport();
  const [confirmingTakedown, setConfirmingTakedown] = useState(false);
  const run = (body: Parameters<typeof resolve.mutate>[0]["body"]) => {
    resolve.mutate({ reportId: report.id, body });
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Actions for the report on ${report.video.title}`}
              disabled={resolve.isPending}
            />
          }
        >
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48">
          {report.status === "open" ? (
            <>
              <DropdownMenuItem
                onClick={() => {
                  run({ status: "dismissed" });
                }}
              >
                Dismiss
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  run({ status: "actioned" });
                }}
              >
                Mark as actioned
              </DropdownMenuItem>
              {report.video.takenDown ? null : (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => {
                      setConfirmingTakedown(true);
                    }}
                  >
                    Take the video down
                  </DropdownMenuItem>
                </>
              )}
            </>
          ) : (
            <DropdownMenuItem
              onClick={() => {
                run({ status: "open" });
              }}
            >
              Reopen
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={confirmingTakedown}
        onOpenChange={setConfirmingTakedown}
        icon={ShieldAlert}
        title={`Take ${report.video.title} down?`}
        description="It stops playing everywhere: the watch page, embeds and playlists. Every open report on it is marked actioned. You can reinstate it from its page."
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

function ReportsTable({ reports }: { reports: AbuseReport[] }) {
  return (
    <div className="bg-card overflow-hidden rounded-xl border shadow-xs">
      <Table>
        <TableHeader className="bg-muted/40">
          <TableRow>
            <TableHead>Video</TableHead>
            <TableHead>Reason</TableHead>
            <TableHead>Details</TableHead>
            <TableHead>Received</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="w-10">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {reports.map((report) => (
            <TableRow key={report.id}>
              <TableCell className="max-w-56">
                <div className="flex flex-col gap-1">
                  <Link
                    to="/videos/$videoId"
                    params={{ videoId: report.video.id }}
                    className="truncate font-medium underline-offset-4 hover:underline"
                  >
                    {report.video.title}
                  </Link>
                  {report.video.takenDown ? (
                    <Badge variant="destructive" className="self-start">
                      Taken down
                    </Badge>
                  ) : null}
                </div>
              </TableCell>
              <TableCell>{ABUSE_REASON_LABELS[report.reason]}</TableCell>
              <TableCell className="max-w-72 text-sm whitespace-normal">
                {report.details ?? <span className="text-muted-foreground">No details</span>}
                {report.reporterEmail ? (
                  <span className="text-muted-foreground block">From {report.reporterEmail}</span>
                ) : null}
              </TableCell>
              <TableCell className="text-muted-foreground">
                <LocalDate value={report.createdAt} />
              </TableCell>
              <TableCell>
                <Badge variant={STATUS_VARIANT[report.status]}>{REPORT_FILTER_LABELS[report.status]}</Badge>
              </TableCell>
              <TableCell>
                <ReportActions report={report} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function ReportsQueue() {
  const { id: orgId } = useActiveOrg();
  const [filter, setFilter] = useState<ReportFilter>("open");
  const reports = useQuery(reportsQueryOptions(orgId, filter));

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <SegmentedControl aria-label="Status" value={filter} onValueChange={setFilter} options={FILTER_OPTIONS} />
        {reports.data ? <span className="text-muted-foreground text-sm">{reports.data.open} open</span> : null}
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
          description="Viewers report videos from the watch page and the embed."
        />
      ) : null}
      {reports.data && reports.data.reports.length > 0 ? <ReportsTable reports={reports.data.reports} /> : null}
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
