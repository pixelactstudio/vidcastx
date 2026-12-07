/** A day; no video is longer, so anything beyond is not a real start time. */
const MAX_START_SECONDS = 24 * 60 * 60;

const DURATION_PATTERN = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/;
const CLOCK_PATTERN = /^\d+(?::\d{1,2}){1,2}$/;

function parseClock(raw: string): number | undefined {
  if (!CLOCK_PATTERN.test(raw)) return undefined;
  const parts = raw.split(":").map(Number);
  if (parts.slice(1).some((part) => part > 59)) return undefined;
  return parts.reduce((total, part) => total * 60 + part, 0);
}

function parseDuration(raw: string): number | undefined {
  const match = DURATION_PATTERN.exec(raw);
  if (!match || raw === "") return undefined;
  const [, hours, minutes, seconds] = match;
  return Number(hours ?? 0) * 3600 + Number(minutes ?? 0) * 60 + Number(seconds ?? 0);
}

function parseText(raw: string): number | undefined {
  if (/^\d+(?:\.\d+)?$/.test(raw)) return Math.floor(Number(raw));
  return parseClock(raw) ?? parseDuration(raw);
}

/**
 * Reads a `?t=` start time into whole seconds: `90`, `1m30s`, `1:30`.
 * Anything that is not a sensible time yields `undefined`, so a mangled link
 * still opens the video from the start.
 */
export function parseStartTime(raw: unknown): number | undefined {
  let seconds: number | undefined;
  if (typeof raw === "number") seconds = Number.isFinite(raw) && raw >= 0 ? Math.floor(raw) : undefined;
  else if (typeof raw === "string") seconds = parseText(raw.trim());
  return seconds !== undefined && seconds <= MAX_START_SECONDS ? seconds : undefined;
}
