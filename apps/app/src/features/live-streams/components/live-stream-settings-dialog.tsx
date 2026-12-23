import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";

import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";

import type { LiveStream } from "#app/features/live-streams/api/live-stream-queries";
import { DialogCancel } from "#app/components/dialog-parts";
import { useUpdateLiveStream } from "#app/features/live-streams/api/live-stream-mutations";
import { liveLimitsQueryOptions } from "#app/features/live-streams/api/live-stream-queries";
import { LiveStreamSections } from "#app/features/live-streams/components/live-stream-sections";
import { useLiveStreamForm } from "#app/features/live-streams/hooks/use-live-stream-form";
import {
  DVR_CEILING_SECONDS,
  formFromStream,
  toUpdateBody,
} from "#app/features/live-streams/validator/live-stream-schema";
import { useActiveOrg } from "#app/features/organizations";

const ID_PREFIX = "live-settings";

export function LiveStreamSettingsDialog({
  stream,
  open,
  onOpenChange,
}: {
  stream: LiveStream;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { id: orgId } = useActiveOrg();
  const limits = useQuery(liveLimitsQueryOptions(orgId, open));
  const dvrMaxSeconds = limits.data?.dvrMaxSeconds ?? DVR_CEILING_SECONDS;
  const update = useUpdateLiveStream(stream.id);
  const form = useLiveStreamForm(formFromStream(stream), dvrMaxSeconds, async (value) => {
    const patch = toUpdateBody(stream, value);
    if (Object.keys(patch).length === 0) {
      onOpenChange(false);
      return;
    }
    try {
      await update.mutateAsync(patch);
      onOpenChange(false);
    } catch (error) {
      // The mutation already logged the failure and showed a toast; the edits stay in the form.
      console.error("live stream settings submit failed", error);
    }
  });

  // Opened again, it shows what the stream has now; the stream polling behind it changes nothing.
  useEffect(() => {
    if (open) form.reset();
  }, [open, form]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Live stream settings</DialogTitle>
          <DialogDescription>
            <span className="max-md:hidden">
              The name and visibility change at once. Mode, latency, DVR, recording and captions apply from the next
              session.
            </span>
            <span className="md:hidden">All but name and visibility wait for the next session.</span>
          </DialogDescription>
        </DialogHeader>
        <form
          aria-label="Live stream settings"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <DialogBody>
            <LiveStreamSections form={form} idPrefix={ID_PREFIX} dvrMaxMinutes={Math.floor(dvrMaxSeconds / 60)} />
          </DialogBody>
          <DialogFooter>
            <DialogCancel />
            <form.AppForm>
              <form.SubmitButton pendingLabel="Saving...">Save settings</form.SubmitButton>
            </form.AppForm>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
