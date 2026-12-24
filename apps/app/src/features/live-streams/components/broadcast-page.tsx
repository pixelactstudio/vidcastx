import { useCallback, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useBlocker } from "@tanstack/react-router";
import {
  ArrowUpRight,
  Lock01,
  Microphone01,
  MicrophoneOff01,
  Monitor01,
  PlayCircle,
  Signal01,
  Square,
  VideoRecorder,
  SlashCircle01,
  VideoRecorderOff,
} from "@untitledui/icons";

import { Button, buttonVariants } from "@vidcastx/ui/components/button";
import { Label } from "@vidcastx/ui/components/label";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Spinner } from "@vidcastx/ui/components/spinner";
import { Switch } from "@vidcastx/ui/components/switch";
import { cn } from "@vidcastx/ui/lib/utils";

import type { LiveStream } from "#app/features/live-streams/api/live-stream-queries";
import type {
  BroadcastPhase,
  BroadcastSource,
  CaptureSettings,
} from "#app/features/live-streams/hooks/use-whip-broadcast";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { Notice } from "#app/components/notice";
import { PageHeader } from "#app/components/page-header";
import { StatusBadge } from "#app/components/status-badge";
import { Steps } from "#app/components/steps";
import { useCreatePublishToken, useLiveStreamAction } from "#app/features/live-streams/api/live-stream-mutations";
import { liveStreamQueryOptions, uploadSpeedQueryOptions } from "#app/features/live-streams/api/live-stream-queries";
import { BroadcastChecklist } from "#app/features/live-streams/components/broadcast-checklist";
import { BroadcastPreview } from "#app/features/live-streams/components/broadcast-preview";
import { LiveStatusBadge } from "#app/features/live-streams/components/live-status-badge";
import { StreamActivity } from "#app/features/live-streams/components/stream-header";
import { useMediaDevices } from "#app/features/live-streams/hooks/use-media-devices";
import { useMicLevel } from "#app/features/live-streams/hooks/use-mic-level";
import { useNow } from "#app/features/live-streams/hooks/use-now";
import { useWhipBroadcast } from "#app/features/live-streams/hooks/use-whip-broadcast";
import { broadcastChecks } from "#app/features/live-streams/utils/broadcast-checks";
import { BROADCAST_QUALITIES, DEFAULT_BROADCAST_QUALITY } from "#app/features/live-streams/utils/broadcast-quality";
import { broadcastSteps } from "#app/features/live-streams/utils/broadcast-steps";
import { captionLanguageLabel } from "#app/features/live-streams/utils/form-summaries";
import { isLiveStatus, LIVE_STATUS_LABELS } from "#app/features/live-streams/utils/live-status";
import { visibilityLabel } from "#app/features/live-streams/utils/stream-labels";
import { useActiveOrg, useCanManage } from "#app/features/organizations";

/** Said to screen readers, and what the system suite waits on. */
const PHASE_LABELS = {
  off: "Choose a camera or a screen to start.",
  ready: "Previewing. Nothing is sent until you go live.",
  connecting: "Connecting to the live server…",
  live: "You are broadcasting.",
  failed: "Not broadcasting.",
} as const satisfies Record<BroadcastPhase, string>;

/** A level above this counts as having heard the microphone. */
const HEARD_LEVEL = 0.08;

const PHONE_BUTTON = "pointer-coarse:h-11 max-md:h-11";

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

/** The broadcast: what is captured, how it is sent, and the hands on it. */
function useBroadcaster(stream: LiveStream) {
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

  const sending = broadcast.phase === "connecting" || broadcast.phase === "live";
  return { broadcast, source, settings, sending, choose, change };
}

type Broadcaster = ReturnType<typeof useBroadcaster>;

function MainButtons({ broadcaster }: { broadcaster: Broadcaster }) {
  const { broadcast, source, settings, sending, choose } = broadcaster;
  const chosen = (value: BroadcastSource) => broadcast.captured !== null && source === value;
  return (
    <div className="flex flex-col-reverse gap-2 md:flex-row md:items-center md:justify-between">
      <div role="group" aria-label="Source" className="flex flex-col gap-2 md:flex-row">
        <Button
          type="button"
          variant="outline"
          className={cn("aria-pressed:bg-selected", PHONE_BUTTON)}
          aria-pressed={chosen("camera")}
          onClick={() => {
            choose("camera");
          }}
        >
          <VideoRecorder />
          Use camera
        </Button>
        {/* Browsers on phones can't share a screen. */}
        <Button
          type="button"
          variant="outline"
          className="aria-pressed:bg-selected max-md:hidden"
          aria-pressed={chosen("screen") || chosen("both")}
          onClick={() => {
            choose("screen");
          }}
        >
          <Monitor01 />
          Share screen
        </Button>
      </div>
      {sending ? (
        <Button
          type="button"
          variant="outline"
          className={cn("border-destructive text-destructive hover:text-destructive", PHONE_BUTTON)}
          onClick={() => void broadcast.stop()}
        >
          <Square />
          Stop broadcasting
        </Button>
      ) : (
        <Button
          type="button"
          className={PHONE_BUTTON}
          disabled={broadcast.captured === null}
          onClick={() => void broadcast.goLive(settings.quality.maxBitrate)}
        >
          <Signal01 />
          Go live
        </Button>
      )}
    </div>
  );
}

/** Shown once something is captured: mute, the devices, the quality and the camera in a corner of the screen. */
function CaptureControls({ broadcaster }: { broadcaster: Broadcaster }) {
  const { broadcast, source, settings, sending, choose, change } = broadcaster;
  const devices = useMediaDevices(broadcast.captured?.media ?? null);
  if (broadcast.captured === null) return null;
  return (
    <div className="flex flex-col gap-4 pt-2">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={broadcast.microphoneOn ? "Mute the microphone" : "Unmute the microphone"}
            disabled={typeof broadcast.captured.microphone !== "string"}
            onClick={broadcast.toggleMicrophone}
          >
            {broadcast.microphoneOn ? <Microphone01 /> : <MicrophoneOff01 />}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={broadcast.cameraOn ? "Turn the camera off" : "Turn the camera on"}
            disabled={source === "screen"}
            onClick={broadcast.toggleCamera}
          >
            {broadcast.cameraOn ? <VideoRecorder /> : <VideoRecorderOff />}
          </Button>
        </div>
        {source === "camera" ? null : (
          <span className="flex items-center gap-2">
            <Switch
              id="broadcast-corner"
              checked={source === "both"}
              onCheckedChange={(checked) => {
                choose(checked ? "both" : "screen");
              }}
            />
            <Label htmlFor="broadcast-corner">Show the camera in a corner</Label>
          </span>
        )}
      </div>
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
  );
}

function SidePanel({
  stream,
  broadcaster,
  level,
}: {
  stream: LiveStream;
  broadcaster: Broadcaster;
  level: number | null;
}) {
  const { id: orgId } = useActiveOrg();
  const { broadcast, source, settings } = broadcaster;
  const speed = useQuery(uploadSpeedQueryOptions(orgId, stream.id));
  const [heard, setHeard] = useState(false);
  if (!heard && level !== null && level > HEARD_LEVEL) setHeard(true);
  return (
    <div className="flex min-w-0 flex-col gap-6">
      {broadcast.phase === "live" ? (
        <section
          aria-label="You are broadcasting"
          className="border-border flex flex-col items-start gap-3 rounded-xl border p-5"
        >
          <h2 className="text-foreground text-base font-semibold">You are broadcasting</h2>
          <p className="text-muted-foreground">Keep this page open. If you close it, the broadcast stops.</p>
          <Link
            to="/live/$liveStreamId"
            params={{ liveStreamId: stream.id }}
            // Beside this page: leaving it would end the broadcast.
            target="_blank"
            className={cn(buttonVariants({ variant: "outline" }))}
          >
            Open the stream page
            <ArrowUpRight />
          </Link>
        </section>
      ) : (
        <section
          aria-label="Go live in three steps"
          className="border-border flex flex-col gap-4 rounded-xl border p-5"
        >
          <h2 className="text-foreground text-base font-semibold">Go live in three steps</h2>
          <Steps label="Steps to go live" steps={broadcastSteps(broadcast.phase, broadcast.captured !== null)} />
        </section>
      )}
      {broadcast.captured === null ? null : (
        <BroadcastChecklist
          items={broadcastChecks({
            source,
            captured: broadcast.captured,
            heard,
            quality: settings.quality,
            uploadSpeed: speed.isLoadingError ? null : speed.data,
            recordingEnabled: stream.recordingEnabled,
            captionLanguage: stream.liveCaptions ? captionLanguageLabel(stream.liveCaptionsLanguage) : null,
          })}
        />
      )}
    </div>
  );
}

function Studio({ stream, broadcaster }: { stream: LiveStream; broadcaster: Broadcaster }) {
  const { broadcast } = broadcaster;
  const level = useMicLevel(broadcast.captured?.media ?? null);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 text-sm lg:grid-cols-[minmax(0,1fr)_22.5rem]">
      <div className="flex min-w-0 flex-col gap-3">
        {broadcast.error === null ? null : (
          <Notice kind="error" title="Could not broadcast">
            {broadcast.error}
          </Notice>
        )}
        <BroadcastPreview captured={broadcast.captured} level={level} microphoneOn={broadcast.microphoneOn} />
        <p className="text-muted-foreground text-xs">
          {broadcast.captured === null ? (
            <>
              Viewers watch at the usual address<span className="max-md:hidden">, a few seconds behind</span>.
            </>
          ) : (
            <>
              Your own picture, without sound.
              <span className="max-md:hidden"> Viewers are a few seconds behind.</span>
            </>
          )}
        </p>
        <p className="sr-only" role="status" data-broadcast-phase={broadcast.phase}>
          {PHASE_LABELS[broadcast.phase]}
        </p>
        <div className="pt-1">
          <MainButtons broadcaster={broadcaster} />
        </div>
        <CaptureControls broadcaster={broadcaster} />
      </div>
      <SidePanel stream={stream} broadcaster={broadcaster} level={level} />
    </div>
  );
}

function Head({ stream, phase }: { stream: LiveStream; phase: BroadcastPhase | "unavailable" }) {
  const live = phase === "live";
  const now = useNow(live || isLiveStatus(stream.status));
  const sendingStatus = phase === "live" ? "active" : phase === "connecting" ? "connected" : null;
  const status = sendingStatus ?? stream.status;
  return (
    <PageHeader
      crumbs={[
        { label: "Live streams", to: "/live/streams" },
        { label: stream.name, to: "/live/streams", liveStream: stream.id },
      ]}
      title="Go live from the browser"
      badges={<LiveStatusBadge status={status} className="max-md:hidden" />}
      description={
        live || phase === "unavailable" ? null : (
          <span className="max-md:hidden">Your camera and microphone, or a screen. Nothing to install.</span>
        )
      }
      facts={
        <>
          <StatusBadge status={LIVE_STATUS_LABELS[status]} className="md:hidden" />
          {live ? (
            <>
              <StatusBadge status={visibilityLabel(stream.visibility)} className="max-md:hidden" />
              {/* The server hears of the broadcast a moment later: until then it would read "Never live yet". */}
              {isLiveStatus(stream.status) ? <StreamActivity stream={stream} now={now} /> : null}
            </>
          ) : phase === "unavailable" ? null : (
            <span className="md:hidden">Your camera and microphone</span>
          )}
        </>
      }
    />
  );
}

function Unavailable({ stream }: { stream: LiveStream }) {
  const enable = useLiveStreamAction(stream.id, "enable");
  if (stream.status === "disabled") {
    return (
      <EmptyState icon={SlashCircle01} title="This stream is disabled" description="Enable it to go live.">
        <Button
          disabled={enable.isPending}
          onClick={() => {
            enable.mutate();
          }}
        >
          {enable.isPending ? <Spinner /> : <PlayCircle />}
          Enable
        </Button>
      </EmptyState>
    );
  }
  return (
    <EmptyState
      icon={VideoRecorderOff}
      title="This stream can't go live from the browser"
      description="It is in passthrough mode, which can't use a browser's sound. Change it to standard mode, or use an encoder such as OBS."
    >
      <Link
        to="/live/$liveStreamId"
        params={{ liveStreamId: stream.id }}
        search={{ tab: "settings" }}
        className={cn(buttonVariants())}
      >
        Open settings
      </Link>
    </EmptyState>
  );
}

function AvailableBroadcast({ stream }: { stream: LiveStream }) {
  const broadcaster = useBroadcaster(stream);
  const { sending } = broadcaster;
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) => sending && current.pathname !== next.pathname,
    enableBeforeUnload: () => sending,
    disabled: !sending,
    withResolver: true,
  });
  return (
    <div className="flex flex-col gap-5">
      <Head stream={stream} phase={broadcaster.broadcast.phase} />
      <Studio stream={stream} broadcaster={broadcaster} />
      <ConfirmDialog
        open={blocker.status === "blocked"}
        onOpenChange={(open) => {
          if (!open) blocker.reset?.();
        }}
        title="Stop broadcasting?"
        description="The broadcast stops when you leave this page."
        cancelLabel="Keep broadcasting"
        confirmLabel="Stop and leave"
        destructive
        onConfirm={() => {
          blocker.proceed?.();
        }}
      />
    </div>
  );
}

/** Go live from the browser: capture a camera, a screen or both and publish it over WHIP with a publish token. */
export function BroadcastPage({ liveStreamId }: { liveStreamId: string }) {
  const { id: orgId } = useActiveOrg();
  const canManage = useCanManage();
  const query = useQuery(liveStreamQueryOptions(orgId, liveStreamId));

  if (query.isPending) return <Skeleton className="aspect-video w-full max-w-3xl" />;
  if (!query.data) {
    return (
      <ErrorState
        title="Could not load the live stream"
        error={query.error}
        description="The server did not answer. The stream itself goes on."
        onRetry={() => {
          void query.refetch();
        }}
      />
    );
  }

  const stream = query.data;
  if (canManage && stream.mode === "standard" && stream.status !== "disabled") {
    return <AvailableBroadcast stream={stream} />;
  }
  return (
    <div className="flex flex-col gap-5">
      <Head stream={stream} phase="unavailable" />
      {canManage ? (
        <Unavailable stream={stream} />
      ) : (
        <EmptyState
          icon={Lock01}
          title="Owners and admins only"
          description="Ask an owner or admin of this organization if you need to go live."
        />
      )}
    </div>
  );
}
