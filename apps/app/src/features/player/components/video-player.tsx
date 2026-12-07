import type { Ref } from "react";
import { useImperativeHandle, useRef } from "react";

import { Alert, AlertDescription } from "@vidcastx/ui/components/alert";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";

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
}

export function VideoPlayer({ src, poster, handle, onTimeUpdate }: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const playback = useHlsPlayback(videoRef, src);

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
    <div className="flex flex-col gap-2">
      <div className="bg-muted relative aspect-video w-full overflow-hidden">
        <video
          ref={videoRef}
          className="size-full bg-black"
          controls
          playsInline
          poster={poster ?? undefined}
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
