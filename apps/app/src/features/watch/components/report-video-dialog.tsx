import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { CircleCheck, Flag } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@vidcastx/ui/components/dialog";
import { Field, FieldLabel } from "@vidcastx/ui/components/field";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";

import type { ReportValues } from "#app/features/watch/validator/report-schema";
import type { AbuseReason } from "#app/lib/abuse-reasons";
import { DialogCancel, DialogIconHeader } from "#app/components/dialog-parts";
import { FormError } from "#app/components/form/form-error";
import { useAppForm } from "#app/components/form/use-app-form";
import { reportBody, ReportSchema } from "#app/features/watch/validator/report-schema";
import { ABUSE_REASON_LABELS, ABUSE_REASONS } from "#app/lib/abuse-reasons";
import { errorMessage, unwrap } from "#app/lib/api-error";
import { publicApi } from "#app/lib/public-api";

function isReason(value: string): value is AbuseReason {
  return (ABUSE_REASONS as readonly string[]).includes(value);
}

function ReportForm({
  playbackId,
  token,
  onDone,
}: {
  playbackId: string;
  token: string | undefined;
  onDone: () => void;
}) {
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
        setSubmitError(errorMessage(error, "Could not send the report"));
      }
    },
  });

  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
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
        {(field) => <field.TextField label="What is wrong? (optional)" multiline />}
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
      <FormError message={submitError} />
      <div className="flex justify-end gap-3">
        <DialogCancel />
        <form.AppForm>
          <form.SubmitButton pendingLabel="Sending...">{submitError ? "Try again" : "Send report"}</form.SubmitButton>
        </form.AppForm>
      </div>
    </form>
  );
}

/** Lets a viewer report the video to its owners (MKT-36). */
export function ReportVideoDialog({
  playbackId,
  token,
  triggerClassName,
}: {
  playbackId: string;
  token: string | undefined;
  triggerClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setSent(false);
      }}
    >
      <DialogTrigger render={<Button variant="ghost" size="sm" className={triggerClassName} />}>
        <Flag />
        Report
      </DialogTrigger>
      <DialogContent>
        <DialogIconHeader icon={sent ? CircleCheck : Flag}>
          <DialogTitle>{sent ? "Report sent" : "Report this video"}</DialogTitle>
          <DialogDescription>
            {sent
              ? "Thank you. The video's owners will look at your report."
              : "Tell the video's owners what is wrong. Reports are private."}
          </DialogDescription>
        </DialogIconHeader>
        {sent ? (
          <div className="flex justify-end">
            <DialogClose render={<Button variant="outline" />}>Close</DialogClose>
          </div>
        ) : (
          <ReportForm
            playbackId={playbackId}
            token={token}
            onDone={() => {
              setSent(true);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
