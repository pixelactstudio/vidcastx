import { useCallback, useRef } from "react";

import { browserViewerId } from "#app/features/watch/utils/viewer-id";
import { publicApi } from "#app/lib/public-api";

/**
 * Counts a view when playback starts. The returned function is safe to call
 * on every play: only the first call of a page load reaches the API (which
 * also dedupes per viewer for 30 minutes). A failed count is logged and
 * never interrupts the video.
 */
export function useRecordView(playbackId: string, token: string | undefined): () => void {
  const recorded = useRef(false);

  return useCallback(() => {
    if (recorded.current) return;
    recorded.current = true;
    publicApi.api.v1
      .playback({ playbackId })
      .views.post({ viewerId: browserViewerId() }, { query: { token } })
      .then((response) => {
        if (response.error) console.error(`could not count the view of ${playbackId}`, response.error.value);
      })
      .catch((error: unknown) => {
        console.error(`could not count the view of ${playbackId}`, error);
      });
  }, [playbackId, token]);
}
