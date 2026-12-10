import type { VidcastxPlayerHandle } from "@vidcastx/player/react";
import { useRef } from "react";

import type { AppPlayerOptions } from "#app/components/app-player";
import type { PlaybackLoad } from "#app/features/watch/api/playback.functions";
import { PublicPlayer } from "#app/features/watch/components/public-player";
import { useEmbedBridge } from "#app/features/watch/hooks/use-embed-bridge";
import { FAILURE_COPY } from "#app/features/watch/utils/playback-load";

interface EmbedPageProps {
  load: PlaybackLoad;
  token: string | undefined;
  startAt: number | undefined;
  options?: AppPlayerOptions;
}

/**
 * The chromeless player for `<iframe>` embeds: nothing but the video, filling the frame. The page
 * that frames it can control it and follow its events with postMessage (`useEmbedBridge`).
 */
export function EmbedPage({ load, token, startAt, options }: EmbedPageProps) {
  const handle = useRef<VidcastxPlayerHandle>(null);
  useEmbedBridge(handle, load.ok);
  return (
    <main className="fixed inset-0 bg-black text-white">
      {load.ok ? (
        <PublicPlayer playback={load.playback} token={token} startAt={startAt} handle={handle} options={options} fill />
      ) : (
        <div className="flex size-full flex-col items-center justify-center gap-1 p-4 text-center">
          <p className="text-sm font-medium">{FAILURE_COPY[load.failure].title}</p>
          <p className="text-xs text-white/70">{FAILURE_COPY[load.failure].description}</p>
        </div>
      )}
    </main>
  );
}
