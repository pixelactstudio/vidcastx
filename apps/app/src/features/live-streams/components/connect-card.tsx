import { useState } from "react";
import { ChevronDown, Info, KeyRound } from "lucide-react";

import { Alert, AlertDescription } from "@vidcastx/ui/components/alert";
import { Button } from "@vidcastx/ui/components/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@vidcastx/ui/components/collapsible";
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
  return (
    <Collapsible>
      <CollapsibleTrigger className="text-muted-foreground hover:text-foreground group/obs flex items-center gap-1 text-sm font-medium">
        <ChevronDown className="size-3.5 transition-transform group-data-panel-open/obs:rotate-180" />
        Every OBS setting
      </CollapsibleTrigger>
      <CollapsibleContent className="pt-3">
        <Table aria-label="OBS settings">
          <TableBody>
            {obsSettings({ server, obsStreamKey: null }).map((setting) => (
              <TableRow key={setting.label}>
                <TableCell className="text-muted-foreground w-0 whitespace-nowrap">{setting.label}</TableCell>
                <TableCell className="font-mono text-sm break-all whitespace-normal">{setting.value}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CollapsibleContent>
    </Collapsible>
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
        <CardDescription>Point OBS, FFmpeg or any RTMP or SRT encoder here.</CardDescription>
        <CardAction>
          <CopyButton
            label="Copy OBS settings"
            value={obsSettingsText({ server: stream.ingest.rtmpUrl, obsStreamKey: null })}
          />
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <CopyField id="ingest-rtmp" label="Server (RTMP)" value={stream.ingest.rtmpUrl} />
          {stream.ingest.rtmpsUrl ? (
            <CopyField id="ingest-rtmps" label="Server (RTMPS)" value={stream.ingest.rtmpsUrl} />
          ) : null}
          <CopyField id="ingest-srt" label="Server (SRT)" value={stream.ingest.srtUrl} />
        </div>
        <StreamKeyRow
          canManage={canManage}
          onReset={() => {
            setConfirming(true);
          }}
        />
        <Alert>
          <Info />
          <AlertDescription>
            Use H.264 video and AAC audio, with a keyframe every 2 seconds. RTMP and SRT are not encrypted: use them
            only over a network you trust{stream.ingest.rtmpsUrl ? "; RTMPS is encrypted" : ""}.
          </AlertDescription>
        </Alert>
        <ObsSettings server={stream.ingest.rtmpUrl} />
      </CardContent>

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        icon={KeyRound}
        title="Reset the stream key?"
        description="The current key stops working for new connections at once. An encoder already streaming is not cut off, but it needs the new key to reconnect."
        confirmLabel="Reset key"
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
