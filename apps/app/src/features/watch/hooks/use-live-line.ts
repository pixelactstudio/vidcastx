import type { PlayerLiveState } from "@vidcastx/player/react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import type { PlaybackInfo } from "#app/features/watch/api/playback.functions";
import { liveLine } from "#app/features/watch/utils/live-line";
import { unwrap } from "#app/lib/api-error";
import { publicApi } from "#app/lib/public-api";
import { useHydrated } from "#app/lib/use-hydrated";

/**
 * The line under a live stream's title. The page was loaded once, so the times are read again each time
 * the player says the stream moved to another state.
 */
export function useLiveLine(playback: PlaybackInfo, token: string | undefined) {
  const [state, setState] = useState<PlayerLiveState | null>(null);
  const hydrated = useHydrated();
  const latest = useQuery({
    queryKey: ["playback", playback.playbackId, "live", state, token ?? null],
    queryFn: async () =>
      unwrap(await publicApi.api.v1.playback({ playbackId: playback.playbackId }).get({ query: { token } })),
    enabled: playback.live && state !== null,
    retry: 1,
  });
  if (latest.isError) console.error("could not read the live stream's times", latest.error);
  // Clock times are the viewer's own, which the server does not know.
  const line = playback.live && hydrated ? liveLine(latest.data ?? playback, new Date()) : null;
  return { state, setState, line };
}
