import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Flag01, XClose } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@vidcastx/ui/components/dialog";
import { Field, FieldLabel } from "@vidcastx/ui/components/field";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { cn } from "@vidcastx/ui/lib/utils";

import type { ReportValues } from "#app/features/watch/validator/report-schema";
import type { AbuseReason } from "#app/lib/abuse-reasons";
import { DialogCancel } from "#app/components/dialog-parts";
import { useAppForm } from "#app/components/form/use-app-form";
import { Notice } from "#app/components/notice";
import { reportBody, ReportSchema } from "#app/features/watch/validator/report-schema";
import { ABUSE_REASON_LABELS, ABUSE_REASONS } from "#app/lib/abuse-reasons";
import { ApiError, unwrap } from "#app/lib/api-error";
import { publicApi } from "#app/lib/public-api";

/* In an embed the form takes the whole frame: a sheet or a box would not fit it. Head and buttons are ruled off. */
const FRAME =
  "inset-0 max-h-none gap-0 rounded-none border-0 p-0 before:hidden md:inset-0 md:max-h-none md:w-full md:max-w-none md:translate-x-0 md:translate-y-0 md:rounded-none md:border-0 md:p-0 [&>form]:flex-1 [&>form]:gap-0";
const FRAME_HEADER = "border-border relative border-b py-4 pr-14 pl-5 md:pr-14";
const FRAME_BODY = "m-0 flex-1 px-5 py-5 md:m-0 md:px-5";

// An embed is narrower than a tablet but is no phone: its buttons stay in one row, so the form keeps its height.
const FRAME_FOOTER =
  "border-border flex-row justify-end border-t px-5 py-3 max-md:*:h-9 max-md:*:w-auto max-md:*:text-sm pointer-coarse:*:h-11";

function isReason(value: string): value is AbuseReason {
  return (ABUSE_REASONS as readonly string[]).includes(value);
}

function failureText(error: unknown): string {
  return error instanceof ApiError && error.status === 429
    ? "Too many reports. Try again later."
    : "Could not send the report";
}

interface ReportTarget {
  playbackId: string;
  /** The `?token=` of the link, for signed videos. */
  token: string | undefined;
}

function ReportForm({ playbackId, token, framed, onDone }: ReportTarget & { framed: boolean; onDone: () => void }) {
  const [submitError, setSubmitError] = useState<string | null>(null);
  const file = useMutation({
    mutationFn: async (values: ReportValues) =>
      unwrap(
        await publicApi.api.v1
          .playback({ playbackId })
          .reports.post(reportBody(values), { query: token ? { token } : {} }),
      ),
  });
  const defaultValues: ReportValues = { reason: "other", details: "", email: "" };
  const form = useAppForm({
    defaultValues,
    validators: { onSubmit: ReportSchema },
    onSubmit: async ({ value }) => {
      setSubmitError(null);
      try {
        await file.mutateAsync(value);
        onDone();
      } catch (error) {
        console.error("could not file the report", error);
        setSubmitError(failureText(error));
      }
    },
  });

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <DialogBody className={cn(framed && FRAME_BODY)}>
        {submitError ? <Notice kind="error" title={submitError} /> : null}
        <form.Field name="reason">
          {(field) => (
            <Field>
              <FieldLabel htmlFor="report-reason">Reason</FieldLabel>
              <NativeSelect
                id="report-reason"
                className="w-full"
                value={field.state.value}
                onChange={(event) => {
                  if (isReason(event.target.value)) field.handleChange(event.target.value);
                }}
              >
                {ABUSE_REASONS.map((reason) => (
                  <NativeSelectOption key={reason} value={reason}>
                    {ABUSE_REASON_LABELS[reason]}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
          )}
        </form.Field>
        <form.AppField name="details">
          {(field) => <field.TextField label="What is wrong? (optional)" multiline className="min-h-33.5" />}
        </form.AppField>
        <form.AppField name="email">
          {(field) => (
            <field.TextField
              label="Your email (optional)"
              type="email"
              description="Only if you want an answer. A copyright notice needs it."
            />
          )}
        </form.AppField>
      </DialogBody>
      <DialogFooter className={cn(framed && FRAME_FOOTER)}>
        <DialogCancel disabled={file.isPending} />
        <form.AppForm>
          <form.SubmitButton pendingLabel="Sending...">Send report</form.SubmitButton>
        </form.AppForm>
      </DialogFooter>
    </form>
  );
}

/** The report form and its thanks, inside a `Dialog`. */
function ReportContent({ playbackId, token, framed }: ReportTarget & { framed: boolean }) {
  const [sent, setSent] = useState(false);
  return (
    <DialogContent size={sent ? "sm" : "default"} showCloseButton={!framed} className={cn(framed && FRAME)}>
      <DialogHeader className={cn(framed && FRAME_HEADER)}>
        <DialogTitle className={cn(framed && "text-base")}>{sent ? "Report sent" : "Report this video"}</DialogTitle>
        {/* The frame of an embed is too low for the sentence above the fields. */}
        <DialogDescription className={cn(framed && !sent && "sr-only")}>
          {sent
            ? "Thank you. The video's owners will look at your report."
            : "Tell the video's owners what is wrong. Reports are private."}
        </DialogDescription>
        {framed ? (
          <DialogClose
            render={<Button variant="ghost" size="icon-sm" className="absolute top-1/2 right-3 -translate-y-1/2" />}
          >
            <XClose />
            <span className="sr-only">Close</span>
          </DialogClose>
        ) : null}
      </DialogHeader>
      {sent ? (
        <DialogFooter className={cn(framed && [FRAME_FOOTER, "mt-auto"])}>
          <DialogClose render={<Button />}>Done</DialogClose>
        </DialogFooter>
      ) : (
        <ReportForm
          playbackId={playbackId}
          token={token}
          framed={framed}
          onDone={() => {
            setSent(true);
          }}
        />
      )}
    </DialogContent>
  );
}

/** The report form of an embed, opened from the player's settings menu. */
export function FramedReportDialog({
  playbackId,
  token,
  open,
  onOpenChange,
}: ReportTarget & { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <ReportContent playbackId={playbackId} token={token} framed />
    </Dialog>
  );
}

/** Lets a viewer report the video to its owners (MKT-36). `alone`: there is no "Share" beside it. */
export function ReportVideoDialog({ playbackId, token, alone = false }: ReportTarget & { alone?: boolean }) {
  return (
    <Dialog>
      <DialogTrigger
        render={
          <Button
            variant={alone ? "outline" : "ghost"}
            className="max-md:border-input max-md:bg-raised max-md:shadow-xs"
          />
        }
      >
        <Flag01 />
        Report
      </DialogTrigger>
      <ReportContent playbackId={playbackId} token={token} framed={false} />
    </Dialog>
  );
}
