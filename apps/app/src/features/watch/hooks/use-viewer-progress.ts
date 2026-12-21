import { useCallback, useEffect, useRef, useState } from "react";

import type { PlayedRange } from "#app/features/watch/utils/watch-progress";
import { PlayedRanges, readSavedPosition, resumePoint, savePosition } from "#app/features/watch/utils/watch-progress";
import { ApiError, unwrap } from "#app/lib/api-error";
import { publicApi } from "#app/lib/public-api";

/** How often the player reports progress while it plays. */
const REPORT_INTERVAL_MS = 10_000;

export function browserStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch (error) {
    console.warn("local storage is unavailable", error);
    return null;
  }
}

/** The position the API holds for the viewer the token names, or undefined when it names none. */
async function serverPosition(playbackId: string, token: string): Promise<number | null | undefined> {
  try {
    const { progress } = unwrap(await publicApi.api.v1.playback({ playbackId }).progress.get({ query: { token } }));
    return progress?.position ?? null;
  } catch (error) {
    // 400: the token names no viewer, so this browser keeps the place itself.
    if (error instanceof ApiError && error.status === 400) return undefined;
    throw error;
  }
}

async function report(playbackId: string, token: string, position: number, ranges: PlayedRange[]): Promise<boolean> {
  try {
    unwrap(await publicApi.api.v1.playback({ playbackId }).progress.post({ position, ranges }, { query: { token } }));
    return true;
  } catch (error) {
    if (error instanceof ApiError && error.status === 400) return false;
    console.error("could not report viewing progress", error);
    return true;
  }
}

interface ViewerProgress {
  /** Where the viewer left off, to offer resuming there; null when there is nothing to resume. */
  resumeAt: number | null;
  /** Feed every time update of the player. */
  onTimeUpdate: (seconds: number) => void;
  /** Report now (pause, end, leaving). */
  flush: () => void;
  dismiss: () => void;
}

/**
 * Resume and progress for a public player (MKT-27). A token that names a viewer keeps their place
 * and what they watched in the API; anyone else's place stays in this browser.
 */
export function useViewerProgress(
  playbackId: string,
  token: string | undefined,
  duration: number | null,
): ViewerProgress {
  const played = useRef(new PlayedRanges());
  const tracked = useRef(false);
  const [resumeAt, setResumeAt] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    const local = () => readSavedPosition(browserStorage(), playbackId);
    const load = async () => {
      const remote = token ? await serverPosition(playbackId, token) : undefined;
      tracked.current = remote !== undefined;
      if (!cancelled) setResumeAt(resumePoint(remote === undefined ? local() : remote, duration));
    };
    load().catch((error: unknown) => {
      console.error("could not load viewing progress", error);
      if (!cancelled) setResumeAt(resumePoint(local(), duration));
    });
    return () => {
      cancelled = true;
    };
  }, [playbackId, token, duration]);

  const flush = useCallback(() => {
    const position = played.current.position;
    // A video opened and left unplayed keeps the place it had.
    if (position > 0) savePosition(browserStorage(), playbackId, position);
    const ranges = played.current.take();
    if (!tracked.current || !token || ranges.length === 0) return;
    void report(playbackId, token, position, ranges).then((ok) => {
      if (!ok) tracked.current = false;
    });
  }, [playbackId, token]);

  const dismiss = useCallback(() => {
    setResumeAt(null);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(flush, REPORT_INTERVAL_MS);
    window.addEventListener("pagehide", flush);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [flush]);

  return {
    resumeAt,
    onTimeUpdate: (seconds) => {
      played.current.update(seconds);
    },
    flush,
    dismiss,
  };
}
