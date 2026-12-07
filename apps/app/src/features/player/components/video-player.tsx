import type { Ref } from "react";
import { useEffect, useImperativeHandle, useRef } from "react";

import { Alert, AlertDescription } from "@vidcastx/ui/components/alert";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { cn } from "@vidcastx/ui/lib/utils";

import { useHlsPlayback } from "#app/features/player/hooks/use-hls-playback";

export interface VideoPlayerHandle {
  /** Jumps to a time (seconds) and starts playing. */
  seekTo: (seconds: number) => void;
}

interface VideoPlayerProps {
  /** HLS master playlist URL (with `?token=` for signed videos). */
  src: string;
  poster?: string | null;
  handle?: Ref<VideoPlayerHandle>;
  /** Called with the playhead position (seconds) as it moves. */
  onTimeUpdate?: (seconds: number) => void;
  /** Where to start (seconds): the video loads parked there. */
  startAt?: number;
  /** Called once, the first time playback starts. */
  onFirstPlay?: () => void;
  /** Fill the parent (a full-viewport embed) instead of keeping a 16:9 box. */
  fill?: boolean;
}

export function VideoPlayer({
  src,
  poster,
  handle,
  onTimeUpdate,
  startAt,
  onFirstPlay,
  fill = false,
}: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const playback = useHlsPlayback(videoRef, src);
  const firstPlayReported = useRef(false);
  const parkedFor = useRef<string | null>(null);

  // Park the playhead at `startAt` once the stream knows its duration, and
  // again whenever the link asks for a different moment.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || startAt === undefined) return;
    const key = `${src}#${String(startAt)}`;
    const park = () => {
      if (parkedFor.current === key) return;
      parkedFor.current = key;
      video.currentTime = startAt;
    };
    if (video.readyState >= HTMLMediaElement.HAVE_METADATA) park();
    video.addEventListener("loadedmetadata", park);
    return () => {
      video.removeEventListener("loadedmetadata", park);
    };
  }, [startAt, src]);

  useImperativeHandle(
    handle,
    () => ({
      seekTo(seconds) {
        const video = videoRef.current;
        if (!video) return;
        video.currentTime = seconds;
        video.play().catch((error: unknown) => {
          console.error("could not start playback after seeking", error);
        });
      },
    }),
    [],
  );

  return (
    <div className={cn("flex flex-col gap-2", fill && "h-full")}>
      <div className={cn("bg-muted relative w-full overflow-hidden", fill ? "min-h-0 flex-1" : "aspect-video")}>
        <video
          ref={videoRef}
          className="size-full bg-black"
          controls
          playsInline
          poster={poster ?? undefined}
          onPlay={() => {
            if (firstPlayReported.current) return;
            firstPlayReported.current = true;
            onFirstPlay?.();
          }}
          onTimeUpdate={(event) => {
            onTimeUpdate?.(event.currentTarget.currentTime);
          }}
        />
      </div>
      {playback.error ? (
        <Alert variant="destructive">
          <AlertDescription>{playback.error}</AlertDescription>
        </Alert>
      ) : null}
      {playback.captions.length > 0 ? (
        <label className="text-muted-foreground flex items-center gap-2 text-xs">
          Captions
          <NativeSelect
            size="sm"
            value={playback.activeCaption}
            onChange={(event) => {
              playback.selectCaption(Number(event.target.value));
            }}
          >
            <NativeSelectOption value={-1}>Off</NativeSelectOption>
            {playback.captions.map((track) => (
              <NativeSelectOption key={track.index} value={track.index}>
                {track.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </label>
      ) : null}
    </div>
  );
}
