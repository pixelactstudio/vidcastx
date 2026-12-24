import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight } from "@untitledui/icons";

import { Button, buttonVariants } from "@vidcastx/ui/components/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";
import { cn } from "@vidcastx/ui/lib/utils";

import type { AbuseReport } from "#app/features/abuse-reports/api/report-queries";
import { useAppForm } from "#app/components/form/use-app-form";
import { StatusBadge } from "#app/components/status-badge";
import { Thumbnail } from "#app/components/thumbnail";
import { reportQueryOptions, useResolveReport } from "#app/features/abuse-reports/api/report-queries";
import { TakeDownDialog } from "#app/features/abuse-reports/components/take-down-dialog";
import { ReportNoteSchema } from "#app/features/abuse-reports/validator/report-note-schema";
import { useActiveOrg } from "#app/features/organizations";
import { ABUSE_REASON_LABELS } from "#app/lib/abuse-reasons";
import { formatDateTime, formatDuration, formatTime, formatViews } from "#app/lib/format";

/** `Today, 9:40 AM`, or the date and time of any other day. */
function momentLabel(value: Date | string, now: number): string {
  const today = new Date(value).toDateString() === new Date(now).toDateString();
  return today ? `Today, ${formatTime(value)}` : formatDateTime(value);
}

type Decision = "dismissed" | "actioned" | "takedown";
const NO_DECISION: { decision: Decision } = { decision: "dismissed" };

interface ReportDialogProps {
  report: AbuseReport;
  now: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function ReportedVideo({ report, others }: { report: AbuseReport; others: number | undefined }) {
  const { video } = report;
  const visibility = video.visibility === "public" ? "Public" : "Private";
  const figures = [video.duration === null ? null : formatDuration(video.duration), formatViews(video.views)]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-3 md:items-start">
      <Thumbnail url={video.thumbnailUrl} className="w-32 rounded-md md:row-span-2 md:w-60 md:rounded-lg" />
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-foreground text-sm font-semibold wrap-anywhere md:text-base">{video.title}</p>
        <p className="text-muted-foreground flex flex-wrap items-center gap-x-1 gap-y-1 text-sm tabular-nums md:gap-x-2">
          <StatusBadge status={visibility} className="max-md:hidden" />
          <span className="md:hidden">{visibility} ·</span>
          {figures}
        </p>
        {video.takenDown ? <StatusBadge status="Taken down" /> : null}
        {others === undefined ? null : (
          <p className={others === 0 ? "text-muted-foreground text-sm max-md:hidden" : "text-muted-foreground text-sm"}>
            {others === 0
              ? "No other report on this video."
              : `${String(others)} other ${others === 1 ? "report" : "reports"} on this video.`}
          </p>
        )}
      </div>
      <Link
        to="/videos/$videoId"
        params={{ videoId: video.id }}
        className={cn(
          buttonVariants({
            variant: "outline",
            className: "col-span-2 pointer-coarse:h-11 md:col-span-1 md:col-start-2 md:justify-self-start",
          }),
        )}
      >
        Open the video
        <ArrowUpRight />
      </Link>
    </div>
  );
}

/** A decided report: the note as text, and who decided. */
function DecisionNote({ report, now }: { report: AbuseReport; now: number }) {
  const by = report.resolvedByName === null ? "" : ` by ${report.resolvedByName}`;
  const when = report.resolvedAt === null ? "" : ` · ${momentLabel(report.resolvedAt, now)}`;
  return (
    <div className="flex flex-col gap-1">
      <p className="text-foreground text-sm font-medium">Note</p>
      <p className="text-foreground text-sm wrap-anywhere whitespace-pre-wrap">{report.resolution ?? "No note"}</p>
      <p className="text-muted-foreground text-xs">
        {report.status === "dismissed" ? "Dismissed" : "Actioned"}
        {by}
        {when}
      </p>
    </div>
  );
}

/** One report in full: its video, the viewer's words, and what to decide. */
export function ReportDialog({ report, now, open, onOpenChange }: ReportDialogProps) {
  const { id: orgId } = useActiveOrg();
  const detail = useQuery(reportQueryOptions(orgId, report.id));
  const resolve = useResolveReport();
  const [takingDown, setTakingDown] = useState(false);
  const current = detail.data ?? report;
  const close = () => {
    onOpenChange(false);
  };
  const decide = (status: "dismissed" | "actioned" | "open", resolution?: string) => {
    resolve.mutate({ reportId: report.id, body: { status, resolution } }, { onSuccess: close });
  };
  const form = useAppForm({
    defaultValues: { note: "" },
    validators: { onSubmit: ReportNoteSchema },
    onSubmitMeta: NO_DECISION,
    onSubmit: ({ value, meta }) => {
      if (meta.decision === "takedown") {
        setTakingDown(true);
        return;
      }
      decide(meta.decision, value.note.trim() || undefined);
    },
  });
  const submit = (decision: Decision) => () => {
    void form.handleSubmit({ decision });
  };
  const isOpen = current.status === "open";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{ABUSE_REASON_LABELS[report.reason]}</DialogTitle>
          <DialogDescription>A viewer reported this video from its watch page.</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
          }}
        >
          <DialogBody>
            <ReportedVideo report={current} others={detail.data?.otherReports} />
            <div className="bg-secondary flex flex-col gap-2 rounded-lg p-4">
              <p className="text-foreground text-sm wrap-anywhere whitespace-pre-wrap">
                {current.details ?? "No details"}
              </p>
              <p className="text-muted-foreground text-xs tabular-nums">
                {momentLabel(current.createdAt, now)} ·{" "}
                {current.reporterEmail ? `from ${current.reporterEmail}` : "no email address left"}
              </p>
            </div>
            {isOpen ? (
              <form.AppField name="note">
                {(field) => (
                  <field.TextField
                    label="Note (optional)"
                    placeholder="What you decided, and why"
                    description="Kept with the report. Owners and admins see it, the viewer does not."
                    multiline
                  />
                )}
              </form.AppField>
            ) : (
              <DecisionNote report={current} now={now} />
            )}
          </DialogBody>
          <DialogFooter>
            {isOpen ? (
              <>
                <Button variant="outline" disabled={resolve.isPending} onClick={submit("dismissed")}>
                  Dismiss
                </Button>
                <Button variant="outline" disabled={resolve.isPending} onClick={submit("actioned")}>
                  Mark as actioned
                </Button>
                {current.video.takenDown ? null : (
                  <Button variant="destructive-outline" disabled={resolve.isPending} onClick={submit("takedown")}>
                    Take the video down
                  </Button>
                )}
              </>
            ) : (
              <Button
                variant="outline"
                disabled={resolve.isPending}
                onClick={() => {
                  decide("open");
                }}
              >
                Reopen
              </Button>
            )}
          </DialogFooter>
        </form>
        <TakeDownDialog
          report={current}
          note={form.state.values.note.trim()}
          open={takingDown}
          onOpenChange={setTakingDown}
          onDone={close}
        />
      </DialogContent>
    </Dialog>
  );
}
