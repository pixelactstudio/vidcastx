import { useEffect, useRef } from "react";
import { Microphone01, MicrophoneOff01, VideoRecorderOff } from "@untitledui/icons";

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

/** The local preview, muted so the speaker does not hear themselves. */
export function BroadcastPreview({
  captured,
  level,
  microphoneOn,
}: {
  captured: Captured | null;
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
      <div className="bg-secondary border-border text-muted-foreground flex aspect-video w-full flex-col items-center justify-center gap-3 rounded-xl border">
        <VideoRecorderOff aria-hidden className="text-icon size-6" />
        <p>
          <span className="max-md:hidden">No camera or screen chosen</span>
          <span className="md:hidden">No camera chosen</span>
        </p>
      </div>
    );
  }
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
      {level === null ? null : <MicMeter level={level} on={microphoneOn} />}
    </div>
  );
}
