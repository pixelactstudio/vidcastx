import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@vidcastx/ui/components/field";
import { Input } from "@vidcastx/ui/components/input";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Switch } from "@vidcastx/ui/components/switch";

import type { CreateLiveStreamBody } from "#app/features/live-streams/validator/live-stream-schema";
import { useAppForm } from "#app/components/form/use-app-form";
import { FolderPicker } from "#app/features/library";
import { liveLimitsQueryOptions } from "#app/features/live-streams/api/live-stream-queries";
import {
  DEFAULT_LIVE_STREAM_FORM,
  DVR_CEILING_SECONDS,
  liveStreamFormSchema,
  toCreateBody,
} from "#app/features/live-streams/validator/live-stream-schema";
import { useActiveOrg } from "#app/features/organizations";

interface CreateLiveStreamDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Resolves when the stream exists; the dialog closes. Rejections keep it open. */
  onCreate: (body: CreateLiveStreamBody) => Promise<unknown>;
}

export function CreateLiveStreamDialog({ open, onOpenChange, onCreate }: CreateLiveStreamDialogProps) {
  const { id: orgId } = useActiveOrg();
  const limits = useQuery(liveLimitsQueryOptions(orgId, open));
  // Until the server's limit is in (or if it cannot be read), the API's own ceiling; the API checks either way.
  const dvrMaxSeconds = limits.data?.dvrMaxSeconds ?? DVR_CEILING_SECONDS;
  const dvrMaxMinutes = Math.floor(dvrMaxSeconds / 60);
  const form = useAppForm({
    defaultValues: DEFAULT_LIVE_STREAM_FORM,
    validators: { onSubmit: liveStreamFormSchema(dvrMaxSeconds) },
    onSubmit: async ({ value }) => {
      try {
        await onCreate(toCreateBody(value));
        onOpenChange(false);
      } catch (error) {
        // The mutation already logged the failure and showed a toast; stay open so it can be retried.
        console.error("create live stream dialog submit failed", error);
      }
    },
  });

  useEffect(() => {
    if (open) form.reset(DEFAULT_LIVE_STREAM_FORM);
  }, [open, form]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Create a live stream</DialogTitle>
          <DialogDescription>
            A live stream is a lasting place to stream to. Its key is shown once, right after it is created.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.AppField name="name">
            {(field) => <field.TextField label="Name" placeholder="Weekly town hall" autoFocus />}
          </form.AppField>

          <form.Field name="folderId">
            {(field) => (
              <Field>
                <FieldLabel>Folder for recordings</FieldLabel>
                <FolderPicker value={field.state.value} onChange={field.handleChange} />
                <FieldDescription>Each session's recording is saved here as a video.</FieldDescription>
              </Field>
            )}
          </form.Field>

          <form.Field name="visibility">
            {(field) => (
              <Field>
                <FieldLabel htmlFor="live-visibility">Visibility and playback</FieldLabel>
                <NativeSelect
                  id="live-visibility"
                  className="w-full"
                  value={field.state.value}
                  onChange={(event) => {
                    field.handleChange(event.target.value === "public" ? "public" : "private");
                  }}
                >
                  <NativeSelectOption value="private">Private (signed playback)</NativeSelectOption>
                  <NativeSelectOption value="public">Public (public playback)</NativeSelectOption>
                </NativeSelect>
                <FieldDescription>
                  Public streams play for anyone with the playback ID. Private streams need a signed playback token.
                </FieldDescription>
              </Field>
            )}
          </form.Field>

          <form.Field name="mode">
            {(field) => (
              <Field>
                <FieldLabel htmlFor="live-mode">Mode</FieldLabel>
                <NativeSelect
                  id="live-mode"
                  className="w-full"
                  value={field.state.value}
                  onChange={(event) => {
                    field.handleChange(event.target.value === "passthrough" ? "passthrough" : "standard");
                  }}
                >
                  <NativeSelectOption value="standard">Standard (quality ladder)</NativeSelectOption>
                  <NativeSelectOption value="passthrough">Passthrough (the encoder's stream as is)</NativeSelectOption>
                </NativeSelect>
                <FieldDescription>
                  Standard re-encodes into several qualities. Passthrough costs least but plays in one quality only.
                </FieldDescription>
              </Field>
            )}
          </form.Field>

          <form.Field name="reconnectWindowSeconds">
            {(field) => {
              const invalid = field.state.meta.isTouched && !field.state.meta.isValid;
              return (
                <Field data-invalid={invalid}>
                  <FieldLabel htmlFor="live-reconnect">Reconnect window (seconds)</FieldLabel>
                  <Input
                    id="live-reconnect"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={1800}
                    aria-invalid={invalid}
                    value={Number.isNaN(field.state.value) ? "" : String(field.state.value)}
                    onBlur={field.handleBlur}
                    onChange={(event) => {
                      field.handleChange(event.target.value === "" ? Number.NaN : Number(event.target.value));
                    }}
                  />
                  <FieldDescription>
                    How long the encoder may be gone before the session ends. Coming back in time continues the same
                    session and recording.
                  </FieldDescription>
                  {invalid ? <FieldError errors={field.state.meta.errors} /> : null}
                </Field>
              );
            }}
          </form.Field>

          {dvrMaxMinutes > 0 ? (
            <form.Field name="dvrWindowMinutes">
              {(field) => {
                const invalid = field.state.meta.isTouched && !field.state.meta.isValid;
                return (
                  <Field data-invalid={invalid}>
                    <FieldLabel htmlFor="live-dvr">DVR window (minutes)</FieldLabel>
                    <Input
                      id="live-dvr"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={dvrMaxMinutes}
                      aria-invalid={invalid}
                      value={Number.isNaN(field.state.value) ? "" : String(field.state.value)}
                      onBlur={field.handleBlur}
                      onChange={(event) => {
                        field.handleChange(event.target.value === "" ? Number.NaN : Number(event.target.value));
                      }}
                    />
                    <FieldDescription>
                      How far back viewers can seek while the stream is live. 0 turns it off; this server allows up to{" "}
                      {dvrMaxMinutes} minutes.
                    </FieldDescription>
                    {invalid ? <FieldError errors={field.state.meta.errors} /> : null}
                  </Field>
                );
              }}
            </form.Field>
          ) : null}

          <form.Field name="recordingEnabled">
            {(field) => (
              <Field orientation="horizontal">
                <Switch
                  id="live-recording"
                  checked={field.state.value}
                  onCheckedChange={(checked) => {
                    field.handleChange(checked);
                  }}
                />
                <FieldLabel htmlFor="live-recording">Record each session as a video</FieldLabel>
              </Field>
            )}
          </form.Field>

          <DialogFooter>
            <form.AppForm>
              <form.SubmitButton pendingLabel="Creating...">Create live stream</form.SubmitButton>
            </form.AppForm>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
