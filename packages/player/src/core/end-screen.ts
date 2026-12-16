/**
 * What the end screen shows when a video ends (WEB-37): nothing, Replay alone, or Replay and an
 * "Up next" button for the video named by `next-playback-id`.
 */

const PLAYBACK_ID = /^pb_[A-Za-z0-9]+$/;

export interface EndScreenInput {
  live: boolean;
  loop: boolean;
  /** The `end-screen` attribute. */
  enabled: boolean;
  nextPlaybackId: string | null;
  nextTitle: string | null;
}

export interface EndScreen {
  next: { playbackId: string; title: string } | null;
}

/** Null when no end screen should show: a live stream, a looping video, or neither option set. */
export function endScreen(input: EndScreenInput): EndScreen | null {
  if (input.live || input.loop) return null;
  const playbackId = input.nextPlaybackId?.trim() ?? "";
  const title = input.nextTitle?.trim() ?? "";
  const next = PLAYBACK_ID.test(playbackId) ? { playbackId, title: title.length > 0 ? title : "Next video" } : null;
  if (!input.enabled && !next) return null;
  return { next };
}
