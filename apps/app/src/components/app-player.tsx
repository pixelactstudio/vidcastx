import type { VidcastxPlayerHandle, VidcastxPlayerOptions } from "@vidcastx/player/react";
import type { Ref } from "react";

import { VidcastxPlayer } from "@vidcastx/player/react";
import { cn } from "@vidcastx/ui/lib/utils";

import { env } from "#app/env";

/** Player options a page can pass on (embed and watch URL parameters). */
export interface AppPlayerOptions extends VidcastxPlayerOptions {
  autoplay?: boolean;
  muted?: boolean;
  loop?: boolean;
}

interface AppPlayerProps {
  playbackId: string;
  /** The playback token of a signed video. */
  token?: string | null;
  /** Where to start (seconds): the video loads parked there. */
  startAt?: number;
  /** Seeks the player (chapters list, transcript). */
  handle?: Ref<VidcastxPlayerHandle>;
  /** Called with the playhead position (seconds) as it moves. */
  onTimeUpdate?: (seconds: number) => void;
  /** Called when the video plays to its end (a playlist moves on). */
  onEnded?: () => void;
  /** Called when playback starts or resumes. */
  onPlay?: () => void;
  /** Called when playback pauses (progress is reported then). */
  onPause?: () => void;
  /** Fill the parent (a full-viewport embed) instead of keeping the video's aspect ratio. */
  fill?: boolean;
  /** Count a view when playback starts. Off for the dashboard's previews, so the team does not inflate its own counts. */
  countViews?: boolean;
  options?: AppPlayerOptions;
}

/**
 * `@vidcastx/player` pointed at this deployment's API. It server-renders as
 * an empty `<vidcastx-player>` box and registers the element after
 * hydration; until then the classes hold its 16:9 space (the player's own
 * styles take over once it loads).
 */
export function AppPlayer({
  playbackId,
  token,
  startAt,
  handle,
  onTimeUpdate,
  onEnded,
  onPause,
  onPlay,
  fill = false,
  countViews = true,
  options = {},
}: AppPlayerProps) {
  return (
    <VidcastxPlayer
      {...options}
      ref={handle}
      playbackId={playbackId}
      apiUrl={env.VITE_API_URL}
      token={token}
      startTime={startAt}
      onTimeUpdate={onTimeUpdate}
      onEnded={onEnded}
      onPause={onPause}
      onPlay={onPlay}
      disableTracking={options.disableTracking === true || !countViews}
      // Square corners, like every other surface in the app; the player's skin rounds them by default.
      className={cn(
        "block w-full overflow-hidden bg-black [--media-border-radius:0px]",
        fill ? "h-full" : "aspect-video",
      )}
    />
  );
}
