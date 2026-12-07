import type { Ref } from "react";

import type { VideoPlayerHandle } from "#app/features/player";
import type { PlaybackInfo } from "#app/features/watch/api/playback.functions";
import { VideoPlayer } from "#app/features/player";
import { useRecordView } from "#app/features/watch/hooks/use-record-view";

interface PublicPlayerProps {
  playback: PlaybackInfo;
  /** The `?token=` of the link, for signed videos. */
  token: string | undefined;
  startAt?: number;
  handle?: Ref<VideoPlayerHandle>;
  onTimeUpdate?: (seconds: number) => void;
  fill?: boolean;
}

/** The player of a public page: plays the playback URL from the API and counts the view. */
export function PublicPlayer({ playback, token, startAt, handle, onTimeUpdate, fill }: PublicPlayerProps) {
  const recordView = useRecordView(playback.playbackId, token);
  if (!playback.playbackUrl) {
    return (
      <div className="bg-muted text-muted-foreground flex aspect-video size-full items-center justify-center p-4 text-center text-sm">
        This video is not ready to play yet.
      </div>
    );
  }

  return (
    <VideoPlayer
      src={playback.playbackUrl}
      poster={playback.posterUrl}
      startAt={startAt}
      handle={handle}
      onTimeUpdate={onTimeUpdate}
      onFirstPlay={recordView}
      fill={fill}
    />
  );
}
