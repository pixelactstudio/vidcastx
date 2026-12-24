/** Identifies the video a resume point belongs to: the API and the playback ID. */
export function sourceKey(apiUrl: string | null, playbackId: string | null): string {
  return `${apiUrl ?? ""}|${playbackId ?? ""}`;
}

/** Where a video stood when it was loaded again. */
export interface ResumeState {
  /** `sourceKey` of the video. */
  source: string;
  /** Seconds. */
  time: number;
  playing: boolean;
}

/**
 * Where a load of `source` picks up: what a recovery or a failed reload `saved` for it, or else
 * the video on show (`current`) when it is the same one, so a renewed token or `reload()` keeps
 * the viewer's place. Another video starts from its own start time.
 */
export function pickResume<T extends ResumeState>(saved: T | null, source: string, current: T | null): T | null {
  if (saved) return saved.source === source ? saved : null;
  return current?.source === source ? current : null;
}
