import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Settings2 } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";

import type { LiveStream } from "#app/features/live-streams/api/live-stream-queries";
import { DialogCancel, DialogIconHeader } from "#app/components/dialog-parts";
import { useUpdateLiveStream } from "#app/features/live-streams/api/live-stream-mutations";
import { liveLimitsQueryOptions } from "#app/features/live-streams/api/live-stream-queries";
import { LiveStreamFields } from "#app/features/live-streams/components/live-stream-fields";
import { useLiveStreamForm } from "#app/features/live-streams/hooks/use-live-stream-form";
import { formatDvrWindow } from "#app/features/live-streams/utils/dvr-window";
import {
  CAPTION_LANGUAGES,
  DVR_CEILING_SECONDS,
  formFromStream,
  toUpdateBody,
} from "#app/features/live-streams/validator/live-stream-schema";
import { useActiveOrg } from "#app/features/organizations";

function captionsLabel(stream: LiveStream): string {
  if (!stream.liveCaptions) return "Off";
  const language = CAPTION_LANGUAGES.find((option) => option.code === stream.liveCaptionsLanguage);
  return `On (${language?.label ?? stream.liveCaptionsLanguage})`;
}

function EditSettingsDialog({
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
      // The mutation already logged the failure and showed a toast; stay open so it can be fixed.
      console.error("live stream settings submit failed", error);
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-xl">
        <DialogIconHeader icon={Settings2}>
          <DialogTitle>Live stream settings</DialogTitle>
          <DialogDescription>
            The name and visibility change at once. Mode, latency, DVR, recording and captions apply from the next
            session.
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
          <LiveStreamFields
            form={form}
            dvrMaxMinutes={Math.floor(dvrMaxSeconds / 60)}
            idPrefix="live-settings"
            developerOpen={stream.externalId !== null || stream.passthrough !== null}
          />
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

/** What the stream is set to, with an editor for owners and admins. */
export function LiveStreamSettingsCard({ stream, canManage }: { stream: LiveStream; canManage: boolean }) {
  const [editing, setEditing] = useState(false);
  const rows = [
    { label: "Mode", value: stream.mode === "passthrough" ? "Passthrough" : "Standard (quality ladder)" },
    { label: "Latency", value: stream.latency === "low" ? "Low (LL-HLS)" : "Standard" },
    { label: "Playback", value: stream.playbackPolicy === "signed" ? "Signed (private)" : "Public" },
    { label: "Playback ID", value: stream.playbackId },
    { label: "WebRTC playback", value: stream.webrtcPlayback ? "On" : "Off" },
    { label: "Reconnect window", value: `${String(stream.reconnectWindowSeconds)} s` },
    { label: "DVR window", value: formatDvrWindow(stream.dvrWindowSeconds) },
    { label: "Recording", value: stream.recordingEnabled ? "Each session becomes a video" : "Off" },
    { label: "Live captions", value: captionsLabel(stream) },
    ...(stream.externalId ? [{ label: "External ID", value: stream.externalId }] : []),
  ];
  return (
    <Card>
      <CardHeader>
        <CardTitle>Settings</CardTitle>
        {canManage ? (
          <CardAction>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setEditing(true);
              }}
            >
              <Settings2 />
              Edit
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent>
        <dl className="grid gap-2 text-sm">
          {rows.map((row) => (
            <div key={row.label} className="flex justify-between gap-3">
              <dt className="text-muted-foreground">{row.label}</dt>
              <dd className="truncate font-medium">{row.value}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
      {canManage ? (
        // A new form each time it opens, from the stream as it is then; the poll's refreshes leave edits alone.
        <EditSettingsDialog
          key={editing ? "open" : "closed"}
          stream={stream}
          open={editing}
          onOpenChange={setEditing}
        />
      ) : null}
    </Card>
  );
}
