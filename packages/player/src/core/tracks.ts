import type { PlaybackChapter, PlaybackMetadata } from "./metadata";

/** A chapter as a cue of the player's `chapters` track (seconds; the title is the cue text). */
export interface ChapterCue {
  startTime: number;
  endTime?: number;
  text: string;
}

/** The text tracks the player adds for one video. Captions come in the HLS stream itself. */
export interface PlayerTracks {
  /** Empty when the video has no chapters. */
  chapters: ChapterCue[];
  /** The storyboard WebVTT for scrub previews, or null for no thumbnails. */
  thumbnailsSrc: string | null;
}

/**
 * The chapters sorted by start, one per start time. A chapter runs to the
 * next one; the last runs to the end of the video when its duration is
 * known, and to the end of the media otherwise. Chapters that start at or
 * after the end are dropped.
 */
export function chapterCues(chapters: readonly PlaybackChapter[], duration: number | null): ChapterCue[] {
  const end = duration !== null && duration > 0 ? duration : null;
  const sorted = chapters
    .filter((chapter) => chapter.start >= 0 && (end === null || chapter.start < end))
    .toSorted((a, b) => a.start - b.start)
    .filter((chapter, index, all) => index === 0 || all[index - 1]?.start !== chapter.start);

  return sorted.map((chapter, index) => {
    const next = sorted[index + 1];
    const endTime = next ? next.start : end;
    return endTime === null
      ? { startTime: chapter.start, text: chapter.title }
      : { startTime: chapter.start, endTime, text: chapter.title };
  });
}

/** Everything the player adds as text tracks for `metadata`. */
export function playerTracks(metadata: PlaybackMetadata): PlayerTracks {
  return {
    chapters: chapterCues(metadata.chapters, metadata.duration),
    thumbnailsSrc: metadata.storyboardUrl,
  };
}

/**
 * Which chapter plays at `time` (seconds): the index of the last chapter
 * that starts at or before it, or -1 before the first one or without
 * chapters. `chapters` must be sorted, as `chapterCues` returns them.
 */
export function chapterIndexAt(chapters: readonly ChapterCue[], time: number): number {
  let found = -1;
  for (const [index, chapter] of chapters.entries()) {
    if (chapter.startTime > time) break;
    found = index;
  }
  return found;
}

/** A chapter start as the menu shows it: `0:05`, `12:30`, `1:02:03`. */
export function formatTimestamp(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = String(total % 60).padStart(2, "0");
  return hours > 0 ? `${String(hours)}:${String(minutes).padStart(2, "0")}:${secs}` : `${String(minutes)}:${secs}`;
}
