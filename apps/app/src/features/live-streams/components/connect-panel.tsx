import { useState } from "react";
import { Key01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Input } from "@vidcastx/ui/components/input";
import { Label } from "@vidcastx/ui/components/label";
import { Table, TableBody, TableCell, TableRow } from "@vidcastx/ui/components/table";
import { cn } from "@vidcastx/ui/lib/utils";

import type { LiveStream, LiveStreamWithKey } from "#app/features/live-streams/api/live-stream-queries";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { CopyButton } from "#app/components/copy-button";
import { CopyField } from "#app/components/copy-field";
import { Section } from "#app/components/section";
import { useResetStreamKey } from "#app/features/live-streams/api/live-stream-mutations";
import { FIELD_ROW } from "#app/features/live-streams/components/field-row";
import { StreamKeyDialog } from "#app/features/live-streams/components/stream-key-dialog";
import { obsSettings, obsSettingsText } from "#app/features/live-streams/utils/obs-settings";

/** What stands in for the key: it was shown once and only its hash is stored. */
const MASKED_KEY = "••••••••••••••••••••••••";

function StreamKeyRow({ canManage, onReset }: { canManage: boolean; onReset: () => void }) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", FIELD_ROW)}>
      <Label htmlFor="stream-key">Stream key</Label>
      <div className="flex gap-2">
        <Input
          id="stream-key"
          readOnly
          value={MASKED_KEY}
          aria-describedby="stream-key-hint"
          className="min-w-0 font-mono pointer-coarse:h-11"
        />
        {canManage ? (
          <Button type="button" variant="outline" className="pointer-coarse:h-11" onClick={onReset}>
            <Key01 />
            Reset key
          </Button>
        ) : null}
      </div>
      <p id="stream-key-hint" className="text-muted-foreground text-xs">
        The key is shown only when the stream is created and when the key is reset.
        {canManage ? " Lost it? Reset it to get a new one." : " Ask an owner or admin to reset it if it is lost."}
      </p>
    </div>
  );
}

function ObsSettings({ server }: { server: string }) {
  return (
    <Section
      title="OBS settings"
      actions={
        <CopyButton size="default" label="Copy OBS settings" value={obsSettingsText({ server, obsStreamKey: null })} />
      }
    >
      {/* The line is on a wrapper: the table itself reaches past the content. */}
      <div className="border-border border-t">
        <Table aria-label="OBS settings">
          <TableBody>
            {obsSettings({ server, obsStreamKey: null }).map((setting) => (
              <TableRow key={setting.label}>
                <TableCell className="text-muted-foreground h-10 w-40 whitespace-normal max-md:w-32">
                  {setting.label}
                </TableCell>
                <TableCell className="text-foreground h-10 break-words whitespace-normal">{setting.value}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </Section>
  );
}

/** Where an encoder connects: server addresses, the masked key and its reset, and the settings to use. */
export function ConnectPanel({ stream, canManage }: { stream: LiveStream; canManage: boolean }) {
  const reset = useResetStreamKey(stream.id);
  const [confirming, setConfirming] = useState(false);
  const [revealed, setRevealed] = useState<LiveStreamWithKey | null>(null);

  return (
    <div className="flex flex-col gap-8">
      <Section
        title="Connect your encoder"
        description="Use H.264 video and AAC audio, with a keyframe every 2 seconds."
      >
        <CopyField id="ingest-rtmp" label="Server (RTMP)" value={stream.ingest.rtmpUrl} className={FIELD_ROW} />
        {stream.ingest.rtmpsUrl ? (
          <CopyField id="ingest-rtmps" label="Server (RTMPS)" value={stream.ingest.rtmpsUrl} className={FIELD_ROW} />
        ) : null}
        <CopyField id="ingest-srt" label="Server (SRT)" value={stream.ingest.srtUrl} className={FIELD_ROW} />
        <StreamKeyRow
          canManage={canManage}
          onReset={() => {
            setConfirming(true);
          }}
        />
      </Section>
      <ObsSettings server={stream.ingest.rtmpUrl} />
      <p className="text-muted-foreground text-xs">
        RTMP and SRT are not encrypted: use them only over a network you trust
        {stream.ingest.rtmpsUrl ? "; RTMPS is encrypted" : ""}.
      </p>

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Reset the stream key?"
        description="The current key stops working for new connections at once. An encoder that is already streaming is not cut off, but it needs the new key to reconnect."
        confirmLabel="Reset key"
        destructive
        pending={reset.isPending}
        onConfirm={() => {
          reset.mutate(undefined, {
            onSuccess: (next) => {
              setConfirming(false);
              setRevealed(next);
            },
          });
        }}
      />
      <StreamKeyDialog
        stream={revealed}
        title="Your new stream key"
        onClose={() => {
          setRevealed(null);
        }}
      />
    </div>
  );
}
