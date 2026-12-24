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

/** What is wrong with one cue, as the end of a sentence about it; null when nothing is. */
export function cueProblem(cue: EditorCue): string | null {
  if (cue.end <= cue.start) return "must end after it starts";
  return cue.text.trim() === "" ? "has no text" : null;
}

/** Why the cues cannot be saved yet, or null. Mirrors the API's checks so the editor says it first. */
export function cuesProblem(cues: readonly EditorCue[]): string | null {
  if (cues.length === 0) return "Add at least one cue";
  const index = cues.findIndex((cue) => cueProblem(cue) !== null);
  const cue = cues[index];
  return cue ? `Cue ${String(index + 1)} ${String(cueProblem(cue))}` : null;
}

/** A new cue after the last one (or at `time` when that is later), two seconds long. */
export function nextCue(cues: readonly EditorCue[], time: number): EditorCue {
  const start = Math.max(time, cues.at(-1)?.end ?? 0);
  return { start, end: start + 2, text: "" };
}
