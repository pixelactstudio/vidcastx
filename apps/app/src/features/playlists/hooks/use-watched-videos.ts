import { useEffect, useState } from "react";

import { browserStorage, readSavedPosition } from "#app/features/watch";

/** Played this far, a video counts as watched. */
const WATCHED_SHARE = 0.9;

interface WatchableVideo {
  playbackId: string;
  duration: number | null;
}

/** How much of each video this browser has played (0 to 1), from the resume places the players keep. */
export function useWatchedVideos(videos: readonly WatchableVideo[], current: number) {
  const [shares, setShares] = useState<ReadonlyMap<string, number>>(new Map());
  const [finished, setFinished] = useState<ReadonlySet<string>>(new Set());
  // Read again on every move to another video: the player left behind has just saved its place.
  useEffect(() => {
    const storage = browserStorage();
    setShares(
      new Map(
        videos.map((video) => {
          const position = readSavedPosition(storage, video.playbackId) ?? 0;
          return [video.playbackId, video.duration ? Math.min(1, position / video.duration) : 0];
        }),
      ),
    );
  }, [videos, current]);

  return {
    share: (playbackId: string) => (finished.has(playbackId) ? 1 : (shares.get(playbackId) ?? 0)),
    watched: (playbackId: string) => finished.has(playbackId) || (shares.get(playbackId) ?? 0) >= WATCHED_SHARE,
    finish: (playbackId: string) => {
      setFinished((previous) => new Set(previous).add(playbackId));
    },
  };
}
