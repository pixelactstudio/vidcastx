/** Largest WebVTT file a caller may upload: 1 MB, hours of dense captions. */
export const MAX_CAPTIONS_BYTES = 1_000_000;

/**
 * A BCP 47 language tag as caption tracks use it: a two or three letter
 * primary language, then optional subtags (`en`, `pt-BR`, `zh-Hant`).
 */
export const LANGUAGE_PATTERN = "^[a-z]{2,3}(-[A-Za-z0-9]{1,8})*$";

const LANGUAGE = new RegExp(LANGUAGE_PATTERN);

export function isLanguageTag(value: string): boolean {
  return LANGUAGE.test(value);
}

/** `HH:MM:SS.mmm` or `MM:SS.mmm`, in seconds; null when malformed. */
function parseTimestamp(value: string): number | null {
  const match = /^(?:(\d{2,}):)?([0-5]\d):([0-5]\d)\.(\d{3})$/.exec(value);
  if (!match) return null;
  const [, hours = "0", minutes = "0", seconds = "0", millis = "0"] = match;
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds) + Number(millis) / 1000;
}

/** A cue timing line: `start --> end`, optionally followed by cue settings. */
function isValidTiming(line: string): boolean {
  const [start = "", rest = ""] = line.split("-->", 2).map((part) => part.trim());
  const end = rest.split(/[\t ]+/, 1)[0] ?? "";
  const startSeconds = parseTimestamp(start);
  const endSeconds = parseTimestamp(end);
  return startSeconds !== null && endSeconds !== null && endSeconds >= startSeconds;
}

export type WebVttCheck = { ok: true; vtt: string; cueCount: number } | { ok: false; error: string };

/**
 * Check that `text` is a WebVTT file a player can use: the `WEBVTT`
 * signature, at least one cue, and every timing line well formed with its
 * end not before its start. Returns the text without a byte order mark and
 * with LF line endings, ready to store.
 */
export function checkWebVtt(text: string): WebVttCheck {
  const vtt = text.replace(/^﻿/, "").replaceAll(/\r\n?/g, "\n");
  const lines = vtt.split("\n");
  if (!/^WEBVTT(?:[\t ].*)?$/.test(lines[0] ?? "")) {
    return { ok: false, error: "Captions must be a WebVTT file starting with WEBVTT" };
  }

  let cueCount = 0;
  for (const [index, line] of lines.entries()) {
    if (!line.includes("-->")) continue;
    if (!isValidTiming(line)) return { ok: false, error: `Invalid cue timing on line ${String(index + 1)}` };
    cueCount += 1;
  }
  if (cueCount === 0) return { ok: false, error: "Captions must contain at least one cue" };
  return { ok: true, vtt, cueCount };
}

/** UTF-8 size of a string, in bytes. */
export function byteLength(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}

/** Human label for a caption track ("English", "Brazilian Portuguese"), from a language tag. */
export function languageLabel(language: string): string {
  if (language === "und") return "Captions";
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(language) ?? language;
  } catch (error) {
    if (error instanceof RangeError) return language;
    throw error;
  }
}
