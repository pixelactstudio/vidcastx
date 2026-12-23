import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Flag01 } from "@untitledui/icons";

import { Pagination } from "@vidcastx/ui/components/pagination";
import { SegmentedControl } from "@vidcastx/ui/sdk/segmented-control";

import type { AbuseReport, ReportFilter } from "#app/features/abuse-reports/api/report-queries";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { RestrictedState } from "#app/components/restricted-state";
import {
  REPORT_FILTER_LABELS,
  REPORT_FILTERS,
  REPORT_PAGE_SIZE,
  reportPageQueryOptions,
} from "#app/features/abuse-reports/api/report-queries";
import { ReportDialog } from "#app/features/abuse-reports/components/report-dialog";
import { ReportsTable } from "#app/features/abuse-reports/components/reports-table";
import { TakeDownDialog } from "#app/features/abuse-reports/components/take-down-dialog";
import { useActiveOrg, useCanManage } from "#app/features/organizations";

const PAGE_SIZES = [REPORT_PAGE_SIZE, 20, 50] as const;
const FILTER_OPTIONS = REPORT_FILTERS.map((value) => ({ value, label: REPORT_FILTER_LABELS[value] }));

/** The report a dialog is about; `open` goes false first, so the dialog can close before it is gone. */
interface Picked {
  report: AbuseReport;
  open: boolean;
}

function ReportsQueue() {
  const { id: orgId } = useActiveOrg();
  const [view, setView] = useState<{ filter: ReportFilter; page: number; limit: number }>({
    filter: "open",
    page: 1,
    limit: REPORT_PAGE_SIZE,
  });
  const [read, setRead] = useState<Picked | null>(null);
  const [takingDown, setTakingDown] = useState<Picked | null>(null);
  const [now] = useState(() => Date.now());
  const list = useQuery(reportPageQueryOptions(orgId, view.filter, view.page, view.limit));
  const { filter, page, limit } = view;

  // Deciding the last report of a page leaves it empty: go back one.
  if (page > 1 && !list.isPlaceholderData && list.data?.reports.length === 0) setView({ ...view, page: page - 1 });

  const reports = list.data?.reports ?? [];
  const total = list.data?.total ?? 0;
  const first = (page - 1) * limit + 1;
  const last = Math.min(page * limit, total);
  const open = (report: AbuseReport) => {
    setRead({ report, open: true });
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <SegmentedControl
          aria-label="Status"
          value={filter}
          onValueChange={(next) => {
            setView({ filter: next, page: 1, limit });
          }}
          options={FILTER_OPTIONS}
        />
        {list.data ? (
          <p className="text-muted-foreground text-sm tabular-nums">{list.data.open.toLocaleString("en-US")} open</p>
        ) : null}
      </div>

      {list.isLoadingError ? (
        <ErrorState
          title="Could not load the reports"
          error={list.error}
          description="The server did not answer. No report is lost."
          onRetry={() => {
            void list.refetch();
          }}
        />
      ) : list.data && total === 0 ? (
        <EmptyState
          icon={Flag01}
          title={filter === "open" ? "No open reports" : "No reports here"}
          description="Viewers report videos from the watch page and the embed."
        />
      ) : (
        <ReportsTable
          reports={reports}
          now={now}
          showStatus={filter === "all"}
          loading={list.isPending ? 5 : undefined}
          onOpen={open}
          onTakeDown={(report) => {
            setTakingDown({ report, open: true });
          }}
        />
      )}

      {total > REPORT_PAGE_SIZE ? (
        <Pagination
          summary={`${String(first)}–${String(last)} of ${list.data?.more ? "the newest " : ""}${String(total)} reports`}
          pageSize={{
            value: limit,
            options: PAGE_SIZES,
            onChange: (next) => {
              setView({ filter, page: 1, limit: next });
            },
          }}
          onPrevious={
            page > 1
              ? () => {
                  setView({ ...view, page: page - 1 });
                }
              : undefined
          }
          onNext={
            page * limit < total
              ? () => {
                  setView({ ...view, page: page + 1 });
                }
              : undefined
          }
        />
      ) : null}

      {read ? (
        <ReportDialog
          key={read.report.id}
          report={read.report}
          now={now}
          open={read.open}
          onOpenChange={(next) => {
            setRead({ report: read.report, open: next });
          }}
        />
      ) : null}
      {takingDown ? (
        <TakeDownDialog
          report={takingDown.report}
          open={takingDown.open}
          onOpenChange={(next) => {
            setTakingDown({ report: takingDown.report, open: next });
          }}
        />
      ) : null}
    </>
  );
}

/** What viewers reported, and taking videos down (MKT-36). Owners and admins only. */
export function ReportsPage() {
  const canManage = useCanManage();
  const { name } = useActiveOrg();
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Reports"
        description={
          <span className="max-md:hidden">
            Videos viewers reported from public pages. Dismiss a report, mark it dealt with, or take the video down.
          </span>
        }
      />
      {canManage ? <ReportsQueue /> : <RestrictedState what="abuse reports" organization={name} />}
    </div>
  );
}
