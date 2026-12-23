import { AppPlayer } from "#app/components/app-player";
import { useViewerProgress } from "#app/features/watch";

interface PublicPlaylistPlayerProps {
  playbackId: string;
  duration: number | null;
  autoplay: boolean;
  fill: boolean;
  onTimeUpdate: (seconds: number) => void;
  onEnded: () => void;
}

/** One video of a playlist. It keeps the viewer's place, which is what marks a video watched. */
export function PublicPlaylistPlayer({
  playbackId,
  duration,
  autoplay,
  fill,
  onTimeUpdate,
  onEnded,
}: PublicPlaylistPlayerProps) {
  const progress = useViewerProgress(playbackId, undefined, duration);
  return (
    <AppPlayer
      playbackId={playbackId}
      fill={fill}
      options={{ autoplay }}
      onTimeUpdate={(seconds) => {
        progress.onTimeUpdate(seconds);
        onTimeUpdate(Math.floor(seconds));
      }}
      onPause={progress.flush}
      onEnded={() => {
        progress.flush();
        onEnded();
      }}
    />
  );
}
