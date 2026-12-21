import { KeyRound, TriangleAlert } from "lucide-react";

import { Alert, AlertDescription } from "@vidcastx/ui/components/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@vidcastx/ui/components/alert-dialog";

import type { LiveStreamWithKey } from "#app/features/live-streams/api/live-stream-queries";
import { CopyButton } from "#app/components/copy-button";
import { CopyField } from "#app/components/copy-field";
import { obsSettingsText } from "#app/features/live-streams/utils/obs-settings";

interface StreamKeyDialogProps {
  /** The stream with its key, or `null` while there is nothing to reveal (the dialog is closed). */
  stream: LiveStreamWithKey | null;
  title: string;
  onClose: () => void;
}

/**
 * Reveals a stream key exactly once, ready to paste into OBS or FFmpeg. It
 * closes only with its button, so a stray click never loses a key that
 * cannot be shown again.
 */
export function StreamKeyDialog({ stream, title, onClose }: StreamKeyDialogProps) {
  return (
    <AlertDialog open={stream !== null}>
      <AlertDialogContent className="data-[size=default]:max-w-[calc(100%-2rem)] data-[size=default]:sm:max-w-xl">
        <AlertDialogHeader>
          <AlertDialogMedia className="bg-brand-subtle text-brand-secondary size-10 rounded-full border-0 shadow-none">
            <KeyRound className="size-5" />
          </AlertDialogMedia>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>
            {stream ? `${stream.name}. ` : ""}Paste the server and stream key into OBS (Settings → Stream, Service
            Custom), or use a full URL with FFmpeg.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {stream ? (
          <div className="flex min-w-0 flex-col gap-3">
            <CopyField id="reveal-server" label="Server" value={stream.ingest.rtmpUrl} />
            <CopyField id="reveal-obs-key" label="Stream key" value={stream.publish.obsStreamKey} />
            <CopyField id="reveal-rtmp-url" label="RTMP URL (FFmpeg)" value={stream.publish.rtmpPublishUrl} />
            {stream.publish.rtmpsPublishUrl ? (
              <CopyField id="reveal-rtmps-url" label="RTMPS URL" value={stream.publish.rtmpsPublishUrl} />
            ) : null}
            <CopyField id="reveal-srt-url" label="SRT URL" value={stream.publish.srtPublishUrl} />
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="text-muted-foreground">Every OBS setting, with this key:</span>
              <CopyButton
                label="Copy OBS settings"
                value={obsSettingsText({ server: stream.ingest.rtmpUrl, obsStreamKey: stream.publish.obsStreamKey })}
              />
            </div>
          </div>
        ) : null}
        <Alert variant="warning">
          <TriangleAlert />
          <AlertDescription>
            This is the only time the stream key is shown. Anyone with it can stream to this live stream. Store it
            somewhere safe now; if it is lost or leaked, reset it.
          </AlertDescription>
        </Alert>
        <AlertDialogFooter>
          <AlertDialogAction onClick={onClose}>I have saved it</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
