const CLOCK = /^(?:(\d+):)?(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/;
const UNITS = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?$/;

/**
 * Reads a start time: plain seconds (`90`, `12.5`), a clock (`1:30`,
 * `1:02:03`) or units like a YouTube link (`1m30s`, `1h2m`). Returns null
 * for an empty or unreadable value, so the video starts at the beginning.
 */
export function parseStartTime(value: string | null | undefined): number | null {
  const text = value?.trim().toLowerCase() ?? "";
  if (text === "") return null;

  if (/^\d+(?:\.\d+)?$/.test(text)) return Number(text);

  const clock = CLOCK.exec(text);
  if (clock) {
    const [, hours = "0", minutes = "0", seconds = "0"] = clock;
    if (Number(seconds) >= 60 || (clock[1] !== undefined && Number(minutes) >= 60)) return null;
    return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
  }

  const units = UNITS.exec(text);
  if (units && (units[1] ?? units[2] ?? units[3]) !== undefined) {
    const [, hours = "0", minutes = "0", seconds = "0"] = units;
    return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
  }
  return null;
}
