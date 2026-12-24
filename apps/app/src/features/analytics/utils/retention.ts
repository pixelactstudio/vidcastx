import { formatRate } from "#app/features/analytics/utils/analytics-format";
import { formatDuration } from "#app/lib/format";
import { activeIndexAt } from "#app/lib/timeline";

interface Chapter {
  start: number;
  title: string;
}

/** The retention report's equal parts as chart points, each named by its time and chapter. */
export function retentionPoints(
  retention: readonly { watching: number; rewatched: number }[],
  duration: number,
  chapters: readonly Chapter[],
) {
  return retention.map((part, index) => {
    const seconds = (index / retention.length) * duration;
    const chapter = chapters[activeIndexAt(chapters, seconds)];
    return {
      key: String(index),
      value: part.watching,
      title: [formatDuration(seconds), chapter?.title].filter(Boolean).join(" · "),
      text: `${formatRate(part.watching)} watching`,
      note: part.rewatched > 0 ? `Rewatched by ${formatRate(part.rewatched)} of viewers` : null,
    };
  });
}

/** Where each chapter after the opening one starts, from 0 to 1. */
export function chapterMarkers(chapters: readonly Chapter[], duration: number) {
  return chapters
    .filter((chapter) => chapter.start > 0 && chapter.start < duration)
    .map((chapter) => ({ at: chapter.start / duration, label: chapter.title }));
}
