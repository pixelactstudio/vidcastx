interface Chapter {
  start: number;
  title: string;
}

/** The chapters as they are saved: in order, with their titles trimmed. */
export function sortedChapters(chapters: readonly Chapter[]): Chapter[] {
  return chapters
    .map((chapter) => ({ start: chapter.start, title: chapter.title.trim() }))
    .toSorted((a, b) => a.start - b.start);
}

/** Why sorted chapters cannot be saved, or null. Mirrors the API's checks so the editor says it first. */
export function chaptersProblem(chapters: readonly Chapter[], duration: number | null): string | null {
  for (const [index, chapter] of chapters.entries()) {
    if (chapter.title === "") return "Give every chapter a title";
    if (chapters[index + 1]?.start === chapter.start) return "Two chapters start at the same time";
    if (duration !== null && chapter.start >= duration) return `"${chapter.title}" starts after the video ends`;
  }
  return null;
}
