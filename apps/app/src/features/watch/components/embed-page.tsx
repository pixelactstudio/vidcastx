import type { PlaybackLoad } from "#app/features/watch/api/playback.functions";
import { PublicPlayer } from "#app/features/watch/components/public-player";
import { FAILURE_COPY } from "#app/features/watch/utils/playback-load";

interface EmbedPageProps {
  load: PlaybackLoad;
  token: string | undefined;
  startAt: number | undefined;
}

/** The chromeless player for `<iframe>` embeds: nothing but the video, filling the frame. */
export function EmbedPage({ load, token, startAt }: EmbedPageProps) {
  return (
    <main className="fixed inset-0 bg-black text-white">
      {load.ok ? (
        <PublicPlayer playback={load.playback} token={token} startAt={startAt} fill />
      ) : (
        <div className="flex size-full flex-col items-center justify-center gap-1 p-4 text-center">
          <p className="text-sm font-medium">{FAILURE_COPY[load.failure].title}</p>
          <p className="text-xs text-white/70">{FAILURE_COPY[load.failure].description}</p>
        </div>
      )}
    </main>
  );
}
