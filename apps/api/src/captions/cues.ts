import { buildWebVttFromCues, checkWebVtt, parseWebVttCues } from "./webvtt";

/** Most cues one edited track may hold: hours of dense dialogue. */
export const MAX_CUES = 10_000;
/** Longest text of one cue, in characters. */
export const MAX_CUE_TEXT = 1000;

/** One cue as the caption editor works on it (MKT-10): times in seconds. */
export interface EditableCue {
  start: number;
  end: number;
  text: string;
  /** WebVTT cue settings (`line:90% align:start`), kept as they were; absent for none. */
  settings?: string;
}

/** `HH:MM:SS.mmm`, `MM:SS.mmm`, or SRT's `HH:MM:SS,mmm`, in seconds; null when malformed. */
export function parseCueTime(value: string): number | null {
  const match = /^(?:(\d{1,}):)?([0-5]?\d):([0-5]\d)[.,](\d{1,3})$/.exec(value.trim());
  if (!match) return null;
  const [, hours = "0", minutes = "0", seconds = "0", fraction = "0"] = match;
  const millis = Number(fraction.padEnd(3, "0"));
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds) + millis / 1000;
}

function pad(value: number, length = 2): string {
  return String(value).padStart(length, "0");
}

/** Seconds as a cue timestamp, `HH:MM:SS.mmm` (WebVTT) or `HH:MM:SS,mmm` (SRT). */
export function formatCueTime(seconds: number, separator: "." | "," = "."): string {
  const totalMillis = Math.max(0, Math.round(seconds * 1000));
  const hours = Math.floor(totalMillis / 3_600_000);
  const minutes = Math.floor((totalMillis % 3_600_000) / 60_000);
  const secs = Math.floor((totalMillis % 60_000) / 1000);
  const millis = totalMillis % 1000;
  return `${pad(hours)}:${pad(minutes)}:${pad(secs)}${separator}${pad(millis, 3)}`;
}

/** Split a timing line into its start, end and the cue settings after the end. */
function splitTiming(timing: string): { start: number; end: number; settings: string } | null {
  const [left = "", right = ""] = timing.split("-->", 2);
  const [endText = "", ...settings] = right.trim().split(/[\t ]+/);
  const start = parseCueTime(left);
  const end = parseCueTime(endText);
  if (start === null || end === null) return null;
  return { start, end, settings: settings.join(" ") };
}

/** The cues of a checked WebVTT file, with numeric times, in file order. */
export function cuesFromWebVtt(vtt: string): EditableCue[] {
  return parseWebVttCues(vtt).flatMap((cue) => {
    const timing = splitTiming(cue.timing);
    if (!timing) return [];
    const parsed: EditableCue = { start: timing.start, end: timing.end, text: cue.text };
    if (timing.settings) parsed.settings = timing.settings;
    return [parsed];
  });
}

/** A cue's words alone, on one line: no WebVTT tags (`<v Ada>`, `<i>`), escapes read. */
export function spokenText(text: string): string {
  // Cut at every "<", so that no tag can form from what is left around a removed one.
  const [first = "", ...rest] = text.split("<");
  return [first, ...rest.map((part) => part.slice(part.indexOf(">") + 1))]
    .join("")
    .replaceAll("&nbsp;", " ")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&")
    .replaceAll(/\s+/g, " ")
    .trim();
}

export type CueCheck = { ok: true; cues: EditableCue[] } | { ok: false; error: string };

/**
 * Check cues an editor sends: at least one, each with text, a start of 0 or more and an end after its
 * start. Returns them sorted by start time (then end), as a player reads them.
 */
export function checkCues(cues: readonly EditableCue[]): CueCheck {
  if (cues.length === 0) return { ok: false, error: "Captions must contain at least one cue" };
  if (cues.length > MAX_CUES) return { ok: false, error: `Captions hold at most ${String(MAX_CUES)} cues` };
  for (const [index, cue] of cues.entries()) {
    const position = `Cue ${String(index + 1)}`;
    if (!Number.isFinite(cue.start) || !Number.isFinite(cue.end) || cue.start < 0) {
      return { ok: false, error: `${position} has an invalid time` };
    }
    if (cue.end <= cue.start) return { ok: false, error: `${position} must end after it starts` };
    if (cue.text.trim() === "") return { ok: false, error: `${position} has no text` };
    if (cue.text.length > MAX_CUE_TEXT) {
      return { ok: false, error: `${position} is longer than ${String(MAX_CUE_TEXT)} characters` };
    }
    if (cue.settings !== undefined && (/[\n\r]/.test(cue.settings) || cue.settings.includes("-->"))) {
      return { ok: false, error: `${position} has invalid cue settings` };
    }
  }
  const sorted = cues.toSorted((a, b) => a.start - b.start || a.end - b.end);
  return { ok: true, cues: sorted };
}

/** A WebVTT file of these cues (checked with `checkCues`). */
export function webVttFromCues(cues: readonly EditableCue[]): string {
  return buildWebVttFromCues(
    cues.map((cue) => ({
      timing: `${formatCueTime(cue.start)} --> ${formatCueTime(cue.end)}${cue.settings ? ` ${cue.settings}` : ""}`,
      text: cue.text,
    })),
  );
}

/** Cue text in SRT: no blank lines (they end a cue) and no `-->`. */
function srtText(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n")
    .replaceAll("-->", "->");
}

/** An SRT file of these cues, numbered from 1. WebVTT cue settings have no SRT form and are dropped. */
export function srtFromCues(cues: readonly EditableCue[]): string {
  return cues
    .map(
      (cue, index) =>
        `${String(index + 1)}\n${formatCueTime(cue.start, ",")} --> ${formatCueTime(cue.end, ",")}\n${srtText(cue.text)}\n`,
    )
    .join("\n");
}

export type SrtConversion = { ok: true; vtt: string; cueCount: number } | { ok: false; error: string };

/**
 * Convert a SubRip (SRT) file to a checked WebVTT file: each block is an optional number, a
 * `HH:MM:SS,mmm --> HH:MM:SS,mmm` line and the text.
 */
export function webVttFromSrt(srt: string): SrtConversion {
  const text = srt.replace(/^﻿/, "").replaceAll(/\r\n?/g, "\n");
  const cues: EditableCue[] = [];
  for (const block of text.split(/\n(?:[\t ]*\n)+/)) {
    const lines = block.split("\n").filter((line, index) => index > 0 || line.trim() !== "");
    const timingIndex = lines.findIndex((line) => line.includes("-->"));
    if (timingIndex === -1) {
      if (lines.some((line) => line.trim() !== ""))
        return { ok: false, error: "Not an SRT file: a block has no timing line" };
      continue;
    }
    const timing = splitTiming(lines[timingIndex] ?? "");
    if (!timing || timing.end < timing.start) {
      return { ok: false, error: `Invalid cue timing in cue ${String(cues.length + 1)}` };
    }
    const cueText = lines
      .slice(timingIndex + 1)
      .map((line) => line.trim())
      .filter(Boolean)
      .join("\n");
    if (cueText) cues.push({ start: timing.start, end: timing.end, text: cueText });
  }
  if (cues.length === 0) return { ok: false, error: "Captions must contain at least one cue" };
  const checked = checkWebVtt(webVttFromCues(cues));
  if (!checked.ok) return checked;
  return { ok: true, vtt: checked.vtt, cueCount: checked.cueCount };
}
