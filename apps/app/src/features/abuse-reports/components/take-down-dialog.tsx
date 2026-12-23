import type { AbuseReport } from "#app/features/abuse-reports/api/report-queries";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { useResolveReport } from "#app/features/abuse-reports/api/report-queries";
import { ABUSE_REASON_LABELS } from "#app/lib/abuse-reasons";

interface TakeDownDialogProps {
  report: AbuseReport;
  /** Kept with the report; without one the reason of the report is. */
  note?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone?: () => void;
}

/** Asks before the reported video stops playing everywhere. */
export function TakeDownDialog({ report, note, open, onOpenChange, onDone }: TakeDownDialogProps) {
  const resolve = useResolveReport();
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Take “${report.video.title}” down?`}
      description="It stops playing everywhere: the watch page, embeds and playlists. Every open report on it is marked actioned. You can reinstate it from its page."
      confirmLabel="Take down"
      destructive
      pending={resolve.isPending}
      onConfirm={() => {
        resolve.mutate(
          {
            reportId: report.id,
            body: { status: "actioned", takeDown: true, resolution: note || ABUSE_REASON_LABELS[report.reason] },
          },
          {
            onSuccess: () => {
              onOpenChange(false);
              onDone?.();
            },
          },
        );
      }}
    />
  );
}
