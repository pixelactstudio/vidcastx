import type { LiveStreamWithKey } from "#app/features/live-streams/api/live-stream-queries";
import { CopyButton } from "#app/components/copy-button";
import { CopyField } from "#app/components/copy-field";
import { SecretDialog } from "#app/components/secret-dialog";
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
    <SecretDialog
      open={stream !== null}
      title={title}
      description="Paste the server and the key into OBS, or use a full address with FFmpeg."
      warningTitle="You see the stream key only now"
      warning="Anyone with it can stream here. Store it somewhere safe. If it is lost or leaked, reset it."
      warningFirst
      className="md:w-140"
      actions={
        stream ? (
          <CopyButton
            size="default"
            label="Copy OBS settings"
            value={obsSettingsText({ server: stream.ingest.rtmpUrl, obsStreamKey: stream.publish.obsStreamKey })}
          />
        ) : null
      }
      onClose={onClose}
    >
      {stream ? (
        <>
          <CopyField id="reveal-server" label="Server" value={stream.ingest.rtmpUrl} />
          <CopyField
            id="reveal-obs-key"
            label="Stream key"
            value={stream.publish.obsStreamKey}
            description="For OBS: Settings, Stream, Service “Custom”."
          />
          <CopyField id="reveal-rtmp-url" label="RTMP address for FFmpeg" value={stream.publish.rtmpPublishUrl} />
          {stream.publish.rtmpsPublishUrl ? (
            <CopyField id="reveal-rtmps-url" label="RTMPS address" value={stream.publish.rtmpsPublishUrl} />
          ) : null}
          <CopyField id="reveal-srt-url" label="SRT address" value={stream.publish.srtPublishUrl} />
        </>
      ) : null}
    </SecretDialog>
  );
}
