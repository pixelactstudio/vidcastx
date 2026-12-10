import type { VidcastxPlayerHandle } from "@vidcastx/player/react";
import { useRef } from "react";

import type { AppPlayerOptions } from "#app/components/app-player";
import type { ViewerPage } from "#app/features/watch/api/playback.functions";
import { PublicPlayer } from "#app/features/watch/components/public-player";
import { isGateFailure, ViewerGate } from "#app/features/watch/components/viewer-gate";
import { useEmbedBridge } from "#app/features/watch/hooks/use-embed-bridge";
import { FAILURE_COPY } from "#app/features/watch/utils/playback-load";
import { accentVariables, brandedPlayerOptions } from "#app/features/watch/utils/viewer-page";

interface EmbedPageProps {
  page: ViewerPage;
  startAt: number | undefined;
  options?: AppPlayerOptions;
  /** Reloads the embed with the token a password bought. */
  onUnlock: (token: string) => void;
}

/**
 * The chromeless player for `<iframe>` embeds: nothing but the video, filling the frame. The page
 * that frames it can control it and follow its events with postMessage (`useEmbedBridge`).
 */
export function EmbedPage({ page, startAt, options = {}, onUnlock }: EmbedPageProps) {
  const handle = useRef<VidcastxPlayerHandle>(null);
  const { load, settings, token } = page;
  useEmbedBridge(handle, load.ok);
  if (!load.ok && isGateFailure(load.failure) && settings) {
    return (
      <main
        className="bg-background text-foreground fixed inset-0 flex items-center justify-center overflow-auto"
        style={accentVariables(settings.branding.accentColor)}
      >
        <ViewerGate
          failure={load.failure}
          playbackId={page.playbackId}
          returnTo={`/v/${page.playbackId}`}
          onUnlock={onUnlock}
          framed
        />
      </main>
    );
  }
  return (
    <main className="fixed inset-0 bg-black text-white">
      {load.ok ? (
        <PublicPlayer
          playback={load.playback}
          token={token}
          startAt={startAt}
          handle={handle}
          options={brandedPlayerOptions(options, settings?.branding)}
          fill
        />
      ) : (
        <div className="flex size-full flex-col items-center justify-center gap-1 p-4 text-center">
          <p className="text-sm font-medium">{FAILURE_COPY[load.failure].title}</p>
          <p className="text-xs text-white/70">{FAILURE_COPY[load.failure].description}</p>
        </div>
      )}
    </main>
  );
}
