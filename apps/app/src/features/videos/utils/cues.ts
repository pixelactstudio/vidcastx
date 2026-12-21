/** One cue as the editor holds it; times in seconds. */
export interface EditorCue {
  start: number;
  end: number;
  text: string;
  settings?: string;
}

/** The cue playing at `time`, or -1. The last one wins when cues overlap. */
export function activeCueIndex(cues: readonly EditorCue[], time: number): number {
  return cues.findLastIndex((cue) => time >= cue.start && time < cue.end);
}

/** Why the cues cannot be saved yet, or null. Mirrors the API's checks so the editor says it first. */
export function cuesProblem(cues: readonly EditorCue[]): string | null {
  if (cues.length === 0) return "Add at least one cue";
  for (const [index, cue] of cues.entries()) {
    const which = `Cue ${String(index + 1)}`;
    if (cue.end <= cue.start) return `${which} must end after it starts`;
    if (cue.text.trim() === "") return `${which} has no text`;
  }
  return null;
}

/** A new cue after the last one (or at `time` when that is later), two seconds long. */
export function nextCue(cues: readonly EditorCue[], time: number): EditorCue {
  const start = Math.max(time, cues.at(-1)?.end ?? 0);
  return { start, end: start + 2, text: "" };
}
