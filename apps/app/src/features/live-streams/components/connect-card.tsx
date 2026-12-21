import { useState } from "react";
import { KeyRound } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Input } from "@vidcastx/ui/components/input";
import { Label } from "@vidcastx/ui/components/label";
import { Table, TableBody, TableCell, TableRow } from "@vidcastx/ui/components/table";

import type { LiveStream, LiveStreamWithKey } from "#app/features/live-streams/api/live-stream-queries";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { CopyButton } from "#app/components/copy-button";
import { CopyField } from "#app/components/copy-field";
import { useResetStreamKey } from "#app/features/live-streams/api/live-stream-mutations";
import { StreamKeyDialog } from "#app/features/live-streams/components/stream-key-dialog";
import { obsSettings, obsSettingsText } from "#app/features/live-streams/utils/obs-settings";

/** What stands in for the key: it was shown once and only its hash is stored. */
const MASKED_KEY = "••••••••••••••••••••••••••••••••";

function StreamKeyRow({ canManage, onReset }: { canManage: boolean; onReset: () => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor="stream-key">Stream key</Label>
      <div className="flex gap-2">
        <Input id="stream-key" readOnly value={MASKED_KEY} aria-describedby="stream-key-hint" className="font-mono" />
        {canManage ? (
          <Button type="button" variant="outline" size="sm" onClick={onReset}>
            <KeyRound />
            Reset key
          </Button>
        ) : null}
      </div>
      <p id="stream-key-hint" className="text-muted-foreground text-sm">
        The key is shown only when the stream is created and when the key is reset.
        {canManage ? " Lost it? Reset it to get a new one." : " Ask an owner or admin to reset it if it is lost."}
      </p>
    </div>
  );
}

function ObsSettings({ server }: { server: string }) {
  const settings = obsSettings({ server, obsStreamKey: null });
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium">OBS settings</h3>
        <CopyButton label="Copy OBS settings" value={obsSettingsText({ server, obsStreamKey: null })} />
      </div>
      <Table aria-label="OBS settings">
        <TableBody>
          {settings.map((setting) => (
            <TableRow key={setting.label}>
              <TableCell className="text-muted-foreground w-0 whitespace-nowrap">{setting.label}</TableCell>
              <TableCell className="font-mono text-sm break-all whitespace-normal">{setting.value}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** Where an encoder connects: server URLs, the masked key and its reset, and the settings to use. */
export function ConnectCard({ stream, canManage }: { stream: LiveStream; canManage: boolean }) {
  const reset = useResetStreamKey(stream.id);
  const [confirming, setConfirming] = useState(false);
  const [revealed, setRevealed] = useState<LiveStreamWithKey | null>(null);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Connect your encoder</CardTitle>
        <CardDescription>Use H.264 video and AAC audio, with a keyframe every 2 seconds.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <CopyField id="ingest-rtmp" label="Server (RTMP)" value={stream.ingest.rtmpUrl} />
        {stream.ingest.rtmpsUrl ? (
          <CopyField id="ingest-rtmps" label="Server (RTMPS)" value={stream.ingest.rtmpsUrl} />
        ) : null}
        <CopyField id="ingest-srt" label="Server (SRT)" value={stream.ingest.srtUrl} />
        <StreamKeyRow
          canManage={canManage}
          onReset={() => {
            setConfirming(true);
          }}
        />
        <ObsSettings server={stream.ingest.rtmpUrl} />
      </CardContent>

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        icon={KeyRound}
        title="Reset the stream key?"
        description="The current key stops working for new connections at once. An encoder already streaming is not cut off, but it needs the new key to reconnect."
        confirmLabel="Reset key"
        destructive
        pending={reset.isPending}
        onConfirm={() => {
          reset.mutate(undefined, {
            onSuccess: (stream) => {
              setConfirming(false);
              setRevealed(stream);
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
    </Card>
  );
}
