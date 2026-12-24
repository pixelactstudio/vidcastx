import type { AppPlayerOptions } from "#app/components/app-player";
import { AppPlayer } from "#app/components/app-player";
import { useViewerProgress } from "#app/features/watch";

interface PublicPlaylistPlayerProps {
  playbackId: string;
  duration: number | null;
  fill: boolean;
  options: AppPlayerOptions;
  /** The viewer picked "Up next" on the end screen. */
  onNext: () => void;
  onEnded: () => void;
}

/** One video of a playlist. It keeps the viewer's place, which is what marks a video watched. */
export function PublicPlaylistPlayer({
  playbackId,
  duration,
  fill,
  options,
  onNext,
  onEnded,
}: PublicPlaylistPlayerProps) {
  const progress = useViewerProgress(playbackId, undefined, duration);
  return (
    <AppPlayer
      playbackId={playbackId}
      fill={fill}
      options={options}
      onTimeUpdate={progress.onTimeUpdate}
      onPause={progress.flush}
      onEnded={() => {
        progress.flush();
        onEnded();
      }}
      onNext={(next) => {
        // The playlist moves on itself, so that its list and its address follow.
        next.preventDefault();
        onNext();
      }}
    />
  );
}
