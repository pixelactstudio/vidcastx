import { useCallback, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  Camera01,
  CameraOff,
  Clock,
  LayersThree01,
  Microphone01,
  MicrophoneOff01,
  Monitor01,
  Signal01,
  Square,
  Terminal,
  Translate01,
} from "@untitledui/icons";

import { Alert, AlertDescription, AlertTitle } from "@vidcastx/ui/components/alert";
import { Button, buttonVariants } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Label } from "@vidcastx/ui/components/label";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { LiveStream } from "#app/features/live-streams/api/live-stream-queries";
import type {
  BroadcastPhase,
  BroadcastSource,
  CaptureSettings,
} from "#app/features/live-streams/hooks/use-whip-broadcast";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { RestrictedState } from "#app/components/restricted-state";
import { useCreatePublishToken } from "#app/features/live-streams/api/live-stream-mutations";
import { liveStreamQueryOptions, uploadSpeedQueryOptions } from "#app/features/live-streams/api/live-stream-queries";
import { BroadcastChecklist } from "#app/features/live-streams/components/broadcast-checklist";
import { BroadcastPreview } from "#app/features/live-streams/components/broadcast-preview";
import { useMediaDevices } from "#app/features/live-streams/hooks/use-media-devices";
import { useMicLevel } from "#app/features/live-streams/hooks/use-mic-level";
import { useWhipBroadcast } from "#app/features/live-streams/hooks/use-whip-broadcast";
import { broadcastChecks } from "#app/features/live-streams/utils/broadcast-checks";
import { BROADCAST_QUALITIES, DEFAULT_BROADCAST_QUALITY } from "#app/features/live-streams/utils/broadcast-quality";
import { deliveryLabel, visibilityLabel } from "#app/features/live-streams/utils/stream-labels";
import { CAPTION_LANGUAGES } from "#app/features/live-streams/validator/live-stream-schema";
import { useActiveOrg, useCanManage } from "#app/features/organizations";

const PHASE_LABELS = {
  off: "Choose a camera or a screen to start.",
  ready: "Previewing. Nothing is sent until you go live.",
  connecting: "Connecting to the live server…",
  live: "You are broadcasting.",
  failed: "Not broadcasting.",
} as const satisfies Record<BroadcastPhase, string>;

const SOURCES = [
  { value: "camera", label: "Camera", icon: Camera01 },
  { value: "screen", label: "Screen", icon: Monitor01 },
  { value: "both", label: "Both", icon: LayersThree01 },
] as const;

/** A level above this counts as having heard the microphone. */
const HEARD_LEVEL = 0.08;

function DevicePicker({
  id,
  label,
  value,
  devices,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  devices: MediaDeviceInfo[];
  disabled: boolean;
  onChange: (deviceId: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <NativeSelect
        id={id}
        className="w-full"
        value={value}
        disabled={disabled}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      >
        <NativeSelectOption value="">Default</NativeSelectOption>
        {devices.map((device, index) => (
          <NativeSelectOption key={device.deviceId} value={device.deviceId}>
            {device.label || `${label} ${String(index + 1)}`}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  );
}

function WhileLive({ stream }: { stream: LiveStream }) {
  const language = CAPTION_LANGUAGES.find((option) => option.code === stream.liveCaptionsLanguage);
  const notes = [
    {
      icon: Clock,
      text:
        stream.latency === "low"
          ? "Viewers are about 2–4 seconds behind you (Low-Latency HLS)."
          : "Viewers are about 6–10 seconds behind you.",
    },
    {
      icon: AlertTriangle,
      text:
        stream.reconnectWindowSeconds > 0
          ? `Keep this tab open. Closing it ends the broadcast; you have ${String(stream.reconnectWindowSeconds)} s to reconnect.`
          : "Keep this tab open. Closing it ends the session.",
    },
    {
      icon: Translate01,
      text: stream.liveCaptions
        ? `Live captions are on, in ${language?.label ?? stream.liveCaptionsLanguage}.`
        : "Live captions are off.",
    },
  ];
  return (
    <Card>
      <CardHeader>
        <CardTitle>While you're live</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {notes.map(({ icon: Icon, text }) => (
          <p key={text} className="bg-secondary flex items-start gap-3 rounded-lg border p-3 text-sm">
            <Icon aria-hidden className="text-muted-foreground mt-0.5 size-4 shrink-0" />
            {text}
          </p>
        ))}
      </CardContent>
    </Card>
  );
}

function Broadcaster({ stream }: { stream: LiveStream }) {
  const { id: orgId } = useActiveOrg();
  const publishToken = useCreatePublishToken(stream.id);
  const { mutateAsync } = publishToken;
  const requestTarget = useCallback(async () => {
    const target = await mutateAsync();
    return { whipUrl: target.whipUrl, token: target.token, iceServers: target.iceServers };
  }, [mutateAsync]);
  const broadcast = useWhipBroadcast(requestTarget);
  const [source, setSource] = useState<BroadcastSource>("camera");
  const [settings, setSettings] = useState<CaptureSettings>({
    cameraId: "",
    microphoneId: "",
    quality: DEFAULT_BROADCAST_QUALITY,
  });
  const media = broadcast.captured?.media ?? null;
  const devices = useMediaDevices(media);
  const level = useMicLevel(media);
  const [heard, setHeard] = useState(false);
  if (!heard && level !== null && level > HEARD_LEVEL) setHeard(true);
  const speed = useQuery(uploadSpeedQueryOptions(orgId, stream.id));
  const sending = broadcast.phase === "connecting" || broadcast.phase === "live";

  function choose(nextSource: BroadcastSource, next: CaptureSettings = settings) {
    setSource(nextSource);
    setSettings(next);
    void broadcast.capture(nextSource, next);
  }

  /** A new device or quality re-opens what is captured; before that it only remembers the choice. */
  function change(patch: Partial<CaptureSettings>) {
    const next = { ...settings, ...patch };
    if (broadcast.captured) choose(source, next);
    else setSettings(next);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-4">
        <BroadcastPreview
          captured={broadcast.captured}
          live={broadcast.phase === "live"}
          level={level}
          microphoneOn={broadcast.microphoneOn}
        />
        <div className="bg-secondary flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3">
          <div role="group" aria-label="Source" className="flex flex-wrap gap-1">
            {SOURCES.map(({ value, label, icon: Icon }) => (
              <Button
                key={value}
                type="button"
                variant={source === value && broadcast.captured ? "outline" : "ghost"}
                aria-pressed={source === value && broadcast.captured !== null}
                onClick={() => {
                  choose(value);
                }}
              >
                <Icon />
                {label}
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={broadcast.microphoneOn ? "Mute the microphone" : "Unmute the microphone"}
              disabled={typeof broadcast.captured?.microphone !== "string"}
              onClick={broadcast.toggleMicrophone}
            >
              {broadcast.microphoneOn ? <Microphone01 /> : <MicrophoneOff01 />}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={broadcast.cameraOn ? "Turn the camera off" : "Turn the camera on"}
              disabled={broadcast.captured === null || source === "screen"}
              onClick={broadcast.toggleCamera}
            >
              {broadcast.cameraOn ? <Camera01 /> : <CameraOff />}
            </Button>
            {sending ? (
              <Button type="button" variant="destructive" onClick={() => void broadcast.stop()}>
                <Square />
                Stop broadcasting
              </Button>
            ) : (
              <Button
                type="button"
                disabled={broadcast.captured === null}
                onClick={() => void broadcast.goLive(settings.quality.maxBitrate)}
              >
                <Signal01 />
                Go live
              </Button>
            )}
          </div>
        </div>
        <p className="text-muted-foreground text-sm" role="status" data-broadcast-phase={broadcast.phase}>
          {PHASE_LABELS[broadcast.phase]}
        </p>
        {broadcast.error === null ? null : (
          <Alert variant="destructive">
            <AlertTitle>Could not broadcast</AlertTitle>
            <AlertDescription>{broadcast.error}</AlertDescription>
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-3">
          <DevicePicker
            id="broadcast-camera"
            label="Camera"
            value={settings.cameraId}
            devices={devices.cameras}
            disabled={source === "screen"}
            onChange={(cameraId) => {
              change({ cameraId });
            }}
          />
          <DevicePicker
            id="broadcast-microphone"
            label="Microphone"
            value={settings.microphoneId}
            devices={devices.microphones}
            disabled={false}
            onChange={(microphoneId) => {
              change({ microphoneId });
            }}
          />
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="broadcast-quality">Quality</Label>
            <NativeSelect
              id="broadcast-quality"
              className="w-full"
              value={settings.quality.value}
              disabled={sending}
              onChange={(event) => {
                const quality = BROADCAST_QUALITIES.find((option) => option.value === event.target.value);
                if (quality) change({ quality });
              }}
            >
              {BROADCAST_QUALITIES.map((quality) => (
                <NativeSelectOption key={quality.value} value={quality.value}>
                  {quality.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-6">
        <BroadcastChecklist
          items={broadcastChecks({
            source,
            captured: broadcast.captured,
            heard,
            quality: settings.quality,
            uploadSpeed: speed.isError ? null : speed.data,
            recordingEnabled: stream.recordingEnabled,
          })}
        />
        <WhileLive stream={stream} />
      </div>
    </div>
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

/** Go live from the browser: capture a camera, a screen or both and publish it over WHIP with a publish token. */
export function BroadcastPage({ liveStreamId }: { liveStreamId: string }) {
  const { id: orgId } = useActiveOrg();
  const canManage = useCanManage();
  const query = useQuery(liveStreamQueryOptions(orgId, liveStreamId));
  const back = (
    <Link to="/live/$liveStreamId" params={{ liveStreamId }} className={buttonVariants({ variant: "ghost" })}>
      <Terminal />
      Use an encoder instead
    </Link>
  );

  if (query.isPending) return <Skeleton className="aspect-video w-full max-w-3xl" />;
  if (query.isError) {
    return (
      <div className="flex flex-col gap-4">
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
    <div className="flex flex-col gap-6">
      <PageHeader
        crumbs={[
          { label: "Live streams", to: "/live/streams" },
          { label: stream.name, to: "/live/streams", liveStream: stream.id },
        ]}
        title="Go live from this browser"
        description={`${stream.name} · ${deliveryLabel(stream)} · ${visibilityLabel(stream.visibility).toLowerCase()}. No encoder needed.`}
        actions={back}
      />
      {canManage ? null : <RestrictedState what="live broadcasts" />}
      {canManage && available ? <Broadcaster stream={stream} /> : null}
      {canManage && !available ? <Unavailable stream={stream} /> : null}
    </div>
  );
}
