import { useNavigate } from "@tanstack/react-router";
import {
  ArrowDown,
  ArrowUpRight,
  CheckCircle,
  DotsVertical,
  File02,
  RefreshCcw01,
  SlashCircle01,
  XCircle,
} from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";

import type { Column } from "#app/components/data-table";
import type { AbuseReport } from "#app/features/abuse-reports/api/report-queries";
import { DataTable } from "#app/components/data-table";
import { ListRow } from "#app/components/list-row";
import { StatusBadge } from "#app/components/status-badge";
import { useResolveReport } from "#app/features/abuse-reports/api/report-queries";
import { ABUSE_REASON_LABELS } from "#app/lib/abuse-reasons";
import { formatDayOrTime, formatShortDate, formatTime } from "#app/lib/format";

const STATUS_BADGES = { open: "Open", actioned: "Actioned", dismissed: "Dismissed" } as const;

interface ReportActionsProps {
  onOpen: (report: AbuseReport) => void;
  onTakeDown: (report: AbuseReport) => void;
}

function RowMenu({ report, onOpen, onTakeDown }: ReportActionsProps & { report: AbuseReport }) {
  const navigate = useNavigate();
  const resolve = useResolveReport();
  const run = (status: "dismissed" | "actioned" | "open") => {
    resolve.mutate({ reportId: report.id, body: { status } });
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="ghost" size="icon-sm" aria-label={`Actions for the report on ${report.video.title}`} />
        }
      >
        <DotsVertical />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          onClick={() => {
            onOpen(report);
          }}
        >
          <File02 />
          Open the report
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => {
            void navigate({ to: "/videos/$videoId", params: { videoId: report.video.id } });
          }}
        >
          <ArrowUpRight />
          Open the video
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {report.status === "open" ? (
          <>
            <DropdownMenuItem
              onClick={() => {
                run("dismissed");
              }}
            >
              <XCircle />
              Dismiss
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                run("actioned");
              }}
            >
              <CheckCircle />
              Mark as actioned
            </DropdownMenuItem>
            {report.video.takenDown ? null : (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => {
                    onTakeDown(report);
                  }}
                >
                  <SlashCircle01 />
                  Take the video down
                </DropdownMenuItem>
              </>
            )}
          </>
        ) : (
          <DropdownMenuItem
            onClick={() => {
              run("open");
            }}
          >
            <RefreshCcw01 />
            Reopen
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function TitleButton({ report, onOpen }: { report: AbuseReport; onOpen: (report: AbuseReport) => void }) {
  return (
    <button
      type="button"
      className="text-foreground focus-visible:ring-ring rounded-xs text-left font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2"
      onClick={() => {
        onOpen(report);
      }}
    >
      {report.video.title}
    </button>
  );
}

function columns(actions: ReportActionsProps, now: number, showStatus: boolean): Column<AbuseReport>[] {
  return [
    {
      key: "video",
      header: "Video",
      className: "w-1/4 min-w-44 whitespace-normal",
      cell: (report) => (
        <span className="flex flex-col items-start gap-1">
          <TitleButton report={report} onOpen={actions.onOpen} />
          {report.video.takenDown ? <StatusBadge status="Taken down" /> : null}
        </span>
      ),
    },
    { key: "reason", header: "Reason", cell: (report) => ABUSE_REASON_LABELS[report.reason] },
    {
      key: "details",
      header: "Details",
      className: "w-full min-w-48 whitespace-normal",
      cell: (report) => (
        <span className="flex flex-col gap-0.5">
          {report.details ? (
            <span className="line-clamp-2 wrap-anywhere">{report.details}</span>
          ) : (
            <span className="text-muted-foreground">No details</span>
          )}
          {report.reporterEmail ? (
            <span className="text-muted-foreground text-xs wrap-anywhere">From {report.reporterEmail}</span>
          ) : null}
        </span>
      ),
    },
    {
      key: "received",
      header: (
        <span className="inline-flex items-center gap-1">
          Received
          <ArrowDown aria-hidden className="size-3.5" />
        </span>
      ),
      cell: (report) => formatDayOrTime(report.createdAt, now),
    },
    ...(showStatus
      ? [
          {
            key: "status",
            header: "Status",
            cell: (report: AbuseReport) => <StatusBadge status={STATUS_BADGES[report.status]} />,
          },
        ]
      : []),
    {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      cell: (report) => <RowMenu report={report} {...actions} />,
    },
  ];
}

/** A phone's row has no room for a year: the time today, the day before that. */
function shortMoment(value: Date | string, now: number): string {
  const today = new Date(value).toDateString() === new Date(now).toDateString();
  return today ? formatTime(value) : formatShortDate(value);
}

interface ReportsTableProps extends ReportActionsProps {
  reports: AbuseReport[];
  now: number;
  /** Only the list of every state says which each report is in. */
  showStatus: boolean;
  loading?: number;
}

/** Reports, newest first, without pictures: what was reported may be disturbing. */
export function ReportsTable({ reports, now, showStatus, loading, onOpen, onTakeDown }: ReportsTableProps) {
  const actions = { onOpen, onTakeDown };
  return (
    <DataTable
      label="Reports"
      columns={columns(actions, now, showStatus)}
      rows={reports}
      rowKey={(report) => report.id}
      sort={{ key: "received", direction: "desc" }}
      loading={loading}
      phone={(report) => (
        <ListRow
          key={report.id}
          title={<TitleButton report={report} onOpen={onOpen} />}
          badges={
            <>
              {report.video.takenDown ? <StatusBadge status="Taken down" /> : null}
              {showStatus ? <StatusBadge status={STATUS_BADGES[report.status]} /> : null}
            </>
          }
          description={
            <>
              <span className="block truncate">
                {ABUSE_REASON_LABELS[report.reason]} · {shortMoment(report.createdAt, now)}
              </span>
              <span className="text-foreground line-clamp-2 whitespace-normal">{report.details ?? "No details"}</span>
            </>
          }
          end={<RowMenu report={report} onOpen={onOpen} onTakeDown={onTakeDown} />}
        />
      )}
    />
  );
}
