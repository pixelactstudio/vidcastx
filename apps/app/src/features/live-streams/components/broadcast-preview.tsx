import { useEffect, useRef } from "react";
import { Microphone01, MicrophoneOff01 } from "@untitledui/icons";

import { cn } from "@vidcastx/ui/lib/utils";

import type { Captured } from "#app/features/live-streams/hooks/use-whip-broadcast";

const METER_BARS = 18;

function MicMeter({ level, on }: { level: number; on: boolean }) {
  const lit = on ? Math.round(level * METER_BARS) : 0;
  const Icon = on ? Microphone01 : MicrophoneOff01;
  return (
    <div
      role="meter"
      aria-label="Microphone level"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={on ? Math.round(level * 100) : 0}
      className="bg-media-chip text-media-fg absolute bottom-3 left-3 flex items-center gap-2 rounded-md px-2 py-1.5"
    >
      <Icon aria-hidden className="size-3.5" />
      <span aria-hidden className="flex gap-0.5">
        {Array.from({ length: METER_BARS }, (_, index) => (
          <span
            key={index}
            className={cn("h-2.5 w-1 rounded-full", index < lit ? "bg-status-ready" : "bg-media-fg/30")}
          />
        ))}
      </span>
    </div>
  );
}

/** The local preview, muted so the speaker does not hear themselves, with what is being captured. */
export function BroadcastPreview({
  captured,
  live,
  level,
  microphoneOn,
}: {
  captured: Captured | null;
  live: boolean;
  level: number | null;
  microphoneOn: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const media = captured?.media ?? null;
  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = media;
  }, [media]);

  if (captured === null) {
    return (
      <div className="bg-code text-code-foreground/70 flex aspect-video w-full items-center justify-center rounded-xl text-sm">
        No camera or screen selected
      </div>
    );
  }
  const { size } = captured;
  return (
    <div className="relative">
      <video
        ref={videoRef}
        aria-label="Your camera or screen"
        className="bg-code aspect-video w-full rounded-xl object-contain"
        autoPlay
        muted
        playsInline
      />
      <span className="bg-media-chip text-media-fg absolute top-3 left-3 flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium">
        <span aria-hidden className={cn("size-1.5 rounded-full", live ? "bg-status-live" : "bg-media-fg/60")} />
        {live ? "Live" : "Preview · not live"}
      </span>
      {size ? (
        <span className="bg-media-chip text-media-fg absolute top-3 right-3 rounded-md px-2 py-1 font-mono text-xs">
          {size.width}×{size.height}
          {size.frameRate ? ` · ${String(Math.round(size.frameRate))} fps` : ""}
        </span>
      ) : null}
      {level === null ? null : <MicMeter level={level} on={microphoneOn} />}
    </div>
  );
}
