/** One cue as the editor holds it; times in seconds. */
export interface EditorCue {
  start: number;
  end: number;
  text: string;
  settings?: string;
}

/** `m:ss.mmm` (or `h:mm:ss.mmm` past an hour), as cue times show in the editor. */
export function formatCueClock(seconds: number): string {
  const totalMillis = Math.max(0, Math.round(seconds * 1000));
  const hours = Math.floor(totalMillis / 3_600_000);
  const minutes = Math.floor((totalMillis % 3_600_000) / 60_000);
  const secs = Math.floor((totalMillis % 60_000) / 1000);
  const millis = totalMillis % 1000;
  const tail = `${String(secs).padStart(2, "0")}.${String(millis).padStart(3, "0")}`;
  return hours > 0
    ? `${String(hours)}:${String(minutes).padStart(2, "0")}:${tail}`
    : `${String(minutes)}:${tail}`;
}

/** `1:02.5`, `01:02:03.250` or plain seconds (`62.5`) as seconds; null when it is not a time. */
export function parseCueClock(text: string): number | null {
  const value = text.trim();
  if (/^\d+(\.\d+)?$/.test(value)) return Number(value);
  const match = /^(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:\.(\d{1,3}))?$/.exec(value);
  if (!match) return null;
  const [, hours = "0", minutes = "0", seconds = "0", fraction = "0"] = match;
  if (Number(seconds) > 59 || (match[1] !== undefined && Number(minutes) > 59)) return null;
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds) + Number(fraction.padEnd(3, "0")) / 1000;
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
