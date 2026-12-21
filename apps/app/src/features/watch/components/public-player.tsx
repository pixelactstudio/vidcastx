import type { VidcastxPlayerHandle } from "@vidcastx/player/react";
import type { Ref } from "react";

import type { AppPlayerOptions } from "#app/components/app-player";
import type { PlaybackInfo } from "#app/features/watch/api/playback.functions";
import { AppPlayer } from "#app/components/app-player";

interface PublicPlayerProps {
  playback: PlaybackInfo;
  /** The `?token=` of the link, for signed videos. */
  token: string | undefined;
  startAt?: number;
  handle?: Ref<VidcastxPlayerHandle>;
  onTimeUpdate?: (seconds: number) => void;
  onEnded?: () => void;
  onPause?: () => void;
  onPlay?: () => void;
  fill?: boolean;
  /** What the link's query string asked of the player. */
  options?: AppPlayerOptions;
}

/**
 * The player of a public page. The player counts the view itself when playback starts.
 * A live stream always gets the player: it shows the waiting, ended and disabled screens
 * itself while the stream has no playback URL.
 */
export function PublicPlayer({
  playback,
  token,
  startAt,
  handle,
  onTimeUpdate,
  onEnded,
  onPause,
  onPlay,
  fill,
  options,
}: PublicPlayerProps) {
  if (!playback.playbackUrl && !playback.live) {
    return (
      <div className="bg-muted text-muted-foreground flex aspect-video size-full items-center justify-center p-4 text-center text-sm">
        This video is not ready to play yet.
      </div>
    );
  }

  return (
    <AppPlayer
      playbackId={playback.playbackId}
      token={token}
      startAt={startAt}
      handle={handle}
      onTimeUpdate={onTimeUpdate}
      onEnded={onEnded}
      onPause={onPause}
      onPlay={onPlay}
      fill={fill}
      options={options}
    />
  );
}
