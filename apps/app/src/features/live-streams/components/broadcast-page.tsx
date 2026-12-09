import { useCallback, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, Camera, MonitorUp, Radio, Square } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@vidcastx/ui/components/alert";
import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { LiveStream } from "#app/features/live-streams/api/live-stream-queries";
import type { BroadcastPhase } from "#app/features/live-streams/hooks/use-whip-broadcast";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { RestrictedState } from "#app/components/restricted-state";
import { useCreatePublishToken } from "#app/features/live-streams/api/live-stream-mutations";
import { liveStreamQueryOptions } from "#app/features/live-streams/api/live-stream-queries";
import { LiveStatusBadge } from "#app/features/live-streams/components/live-status-badge";
import { useWhipBroadcast } from "#app/features/live-streams/hooks/use-whip-broadcast";
import { useActiveOrg, useCanManage } from "#app/features/organizations";

const PHASE_LABELS = {
  off: "Choose a camera or a screen to start.",
  ready: "Previewing. Nothing is sent until you go live.",
  connecting: "Connecting to the live server…",
  live: "You are broadcasting.",
  failed: "Not broadcasting.",
} as const satisfies Record<BroadcastPhase, string>;

function BackToStream({ liveStreamId }: { liveStreamId: string }) {
  return (
    <Link
      to="/live/$liveStreamId"
      params={{ liveStreamId }}
      className="text-muted-foreground hover:text-foreground flex items-center gap-1 self-start text-xs underline-offset-4 hover:underline"
    >
      <ArrowLeft className="size-3" />
      Back to the stream
    </Link>
  );
}

/** The local preview: muted, so the speaker does not hear themselves. */
function LocalPreview({ media }: { media: MediaStream | null }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = media;
  }, [media]);

  if (media === null) {
    return (
      <div className="bg-muted text-muted-foreground flex aspect-video w-full items-center justify-center rounded-md text-xs">
        No camera or screen selected
      </div>
    );
  }
  return (
    <video
      ref={videoRef}
      aria-label="Your camera or screen"
      className="aspect-video w-full rounded-md bg-black object-contain"
      autoPlay
      muted
      playsInline
    />
  );
}

function Broadcaster({ stream }: { stream: LiveStream }) {
  const publishToken = useCreatePublishToken(stream.id);
  const { mutateAsync } = publishToken;
  const requestTarget = useCallback(async () => {
    const target = await mutateAsync();
    return { whipUrl: target.whipUrl, token: target.token, iceServers: target.iceServers };
  }, [mutateAsync]);
  const broadcast = useWhipBroadcast(requestTarget);
  const sending = broadcast.phase === "connecting" || broadcast.phase === "live";

  return (
    <Card>
      <CardHeader>
        <CardTitle>Go live from this browser</CardTitle>
        <CardDescription>
          Streams your camera and microphone, or a screen, over WebRTC. Viewers watch through the usual playback URL,
          a few seconds behind. Keep this page open while you are live.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <LocalPreview media={broadcast.media} />
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => void broadcast.capture("camera")}>
            <Camera />
            Use camera
          </Button>
          <Button type="button" variant="outline" onClick={() => void broadcast.capture("screen")}>
            <MonitorUp />
            Share screen
          </Button>
          {sending ? (
            <Button type="button" variant="destructive" onClick={() => void broadcast.stop()}>
              <Square />
              Stop broadcasting
            </Button>
          ) : (
            <Button type="button" disabled={broadcast.media === null} onClick={() => void broadcast.goLive()}>
              <Radio />
              Go live
            </Button>
          )}
        </div>
        <p className="text-muted-foreground text-xs" role="status" data-broadcast-phase={broadcast.phase}>
          {PHASE_LABELS[broadcast.phase]}
        </p>
        {broadcast.error === null ? null : (
          <Alert variant="destructive">
            <AlertTitle>Could not broadcast</AlertTitle>
            <AlertDescription>{broadcast.error}</AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}

function Unavailable({ stream }: { stream: LiveStream }) {
  const reason =
    stream.mode === "passthrough"
      ? "Browsers send Opus audio, which passthrough cannot copy into HLS. Switch the stream to standard mode to go live from the browser, or use an encoder such as OBS."
      : "The stream is disabled. Enable it to go live.";
  return (
    <Alert>
      <AlertTitle>Browser broadcasting is not available for this stream</AlertTitle>
      <AlertDescription>{reason}</AlertDescription>
    </Alert>
  );
}

/** Go live from the browser: capture a camera or a screen and publish it over WHIP with a publish token. */
export function BroadcastPage({ liveStreamId }: { liveStreamId: string }) {
  const { id: orgId } = useActiveOrg();
  const canManage = useCanManage();
  const query = useQuery(liveStreamQueryOptions(orgId, liveStreamId));

  if (query.isPending) return <Skeleton className="aspect-video w-full max-w-3xl" />;
  if (query.isError) {
    return (
      <div className="flex flex-col gap-4">
        <BackToStream liveStreamId={liveStreamId} />
        <ErrorState
          title="Could not load the live stream"
          error={query.error}
          onRetry={() => {
            void query.refetch();
          }}
        />
      </div>
    );
  }

  const stream = query.data;
  const available = stream.mode === "standard" && stream.status !== "disabled";
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <BackToStream liveStreamId={liveStreamId} />
      <PageHeader title={`Broadcast · ${stream.name}`} actions={<LiveStatusBadge status={stream.status} />} />
      {canManage ? null : <RestrictedState what="live broadcasts" />}
      {canManage && available ? <Broadcaster stream={stream} /> : null}
      {canManage && !available ? <Unavailable stream={stream} /> : null}
    </div>
  );
}
