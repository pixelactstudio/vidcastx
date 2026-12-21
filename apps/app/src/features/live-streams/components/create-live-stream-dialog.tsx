import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Radio } from "lucide-react";

import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@vidcastx/ui/components/dialog";

import type { CreateLiveStreamBody } from "#app/features/live-streams/validator/live-stream-schema";
import { DialogCancel, DialogIconHeader } from "#app/components/dialog-parts";
import { liveLimitsQueryOptions } from "#app/features/live-streams/api/live-stream-queries";
import { LiveStreamFields } from "#app/features/live-streams/components/live-stream-fields";
import { useLiveStreamForm } from "#app/features/live-streams/hooks/use-live-stream-form";
import {
  DEFAULT_LIVE_STREAM_FORM,
  DVR_CEILING_SECONDS,
  toCreateBody,
} from "#app/features/live-streams/validator/live-stream-schema";
import { organizationSettingsQueryOptions, useActiveOrg } from "#app/features/organizations";

interface CreateLiveStreamDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Resolves when the stream exists; the dialog closes. Rejections keep it open. */
  onCreate: (body: CreateLiveStreamBody) => Promise<unknown>;
}

export function CreateLiveStreamDialog({ open, onOpenChange, onCreate }: CreateLiveStreamDialogProps) {
  const { id: orgId } = useActiveOrg();
  const limits = useQuery(liveLimitsQueryOptions(orgId, open));
  const settings = useQuery({ ...organizationSettingsQueryOptions(orgId), enabled: open });
  const captionsByDefault = settings.data?.liveCaptionsEnabled === true;
  // Until the server's limit is in (or if it cannot be read), the API's own ceiling; the API checks either way.
  const dvrMaxSeconds = limits.data?.dvrMaxSeconds ?? DVR_CEILING_SECONDS;
  const dvrMaxMinutes = Math.floor(dvrMaxSeconds / 60);
  const form = useLiveStreamForm(DEFAULT_LIVE_STREAM_FORM, dvrMaxSeconds, async (value) => {
    try {
      await onCreate(toCreateBody(value));
      onOpenChange(false);
    } catch (error) {
      // The mutation already logged the failure and showed a toast; stay open so it can be retried.
      console.error("create live stream dialog submit failed", error);
    }
  });

  useEffect(() => {
    if (open) form.reset(DEFAULT_LIVE_STREAM_FORM);
  }, [open, form]);

  // After the reset above: the organization's default, which the switch can still turn off.
  useEffect(() => {
    if (open && captionsByDefault) form.setFieldValue("liveCaptions", true);
  }, [open, captionsByDefault, form]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-xl">
        <DialogIconHeader icon={Radio}>
          <DialogTitle>Create a live stream</DialogTitle>
          <DialogDescription>
            A live stream is a lasting place to stream to. Its key is shown once, right after it is created.
          </DialogDescription>
        </DialogIconHeader>
        <form
          className="flex flex-col gap-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <LiveStreamFields form={form} dvrMaxMinutes={dvrMaxMinutes} idPrefix="live-create" />

          <DialogFooter>
            <DialogCancel />
            <form.AppForm>
              <form.SubmitButton pendingLabel="Creating...">Create live stream</form.SubmitButton>
            </form.AppForm>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
