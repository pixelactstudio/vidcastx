/** `45 s`, `12 min`, `3 h 05 min`: watch time at a glance. */
export function formatWatchTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0 s";
  const total = Math.round(seconds);
  if (total < 60) return `${String(total)} s`;
  const minutes = Math.floor(total / 60);
  if (minutes < 60) return `${String(minutes)} min`;
  const hours = Math.floor(minutes / 60);
  // Past a hundred hours the minutes are noise.
  if (hours >= 100) return `${hours.toLocaleString("en-US")} h`;
  return `${String(hours)} h ${String(minutes % 60).padStart(2, "0")} min`;
}

/** `3,635 h 39 min`: time that is billed for keeps its minutes. */
export function formatExactTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 3600) return formatWatchTime(seconds);
  const minutes = Math.floor(Math.round(seconds) / 60);
  return `${Math.floor(minutes / 60).toLocaleString("en-US")} h ${String(minutes % 60).padStart(2, "0")} min`;
}

/** `42%` from a 0 to 1 rate. */
export function formatRate(rate: number): string {
  return `${String(Math.round(Math.min(1, Math.max(0, rate)) * 100))}%`;
}

/** `+8.1%` against the period before; null when there was nothing to compare with. */
export function formatChange(current: number, previous: number): string | null {
  if (previous <= 0) return null;
  const change = Math.round(((current - previous) / previous) * 1000) / 10;
  return `${change > 0 ? "+" : ""}${change.toLocaleString("en-US")}%`;
}

/** `+2 pts` between two 0 to 1 rates; null when they round to the same. */
export function formatRateChange(current: number, previous: number): string | null {
  const points = Math.round(current * 100) - Math.round(previous * 100);
  if (points === 0) return null;
  return `${points > 0 ? "+" : ""}${String(points)} pts`;
}

/** `1,234`. */
export function formatCount(count: number): string {
  return count.toLocaleString("en-US");
}

/** A country's English name; the code itself when the browser does not know it. */
export function countryName(code: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch (error) {
    if (error instanceof RangeError) return code;
    throw error;
  }
}

const DEVICE_LABELS = {
  desktop: "Computer",
  mobile: "Phone",
  tablet: "Tablet",
  tv: "TV",
  other: "Other",
} as const;

export function deviceLabel(device: keyof typeof DEVICE_LABELS): string {
  return DEVICE_LABELS[device];
}

/** The API sends `YYYY-MM-DD`; Eden may hand it over as a Date at UTC midnight. */
function dayOf(day: string | Date): Date {
  return typeof day === "string" ? new Date(`${day}T00:00:00Z`) : day;
}

/** `2026-12-15`, whichever way the day came. */
export function dayKey(day: string | Date): string {
  return dayOf(day).toISOString().slice(0, 10);
}

/** `Mon, Dec 15`: a day in a chart's tooltip. */
export function formatWeekday(day: string | Date): string {
  return dayOf(day).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** `Dec 9` for a `YYYY-MM-DD` day, read as UTC like the API counts it. */
export function formatDay(day: string | Date): string {
  return dayOf(day).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/** `Dec 1 to Dec 8`, with the years once the two differ. */
export function formatRange(from: string | Date, to: string | Date): string {
  const [first, last] = [dayKey(from), dayKey(to)];
  const sameYear = first.slice(0, 4) === last.slice(0, 4);
  const day = (key: string) => (sameYear ? formatDay(key) : `${formatDay(key)}, ${key.slice(0, 4)}`);
  return `${day(first)} to ${day(last)}`;
}

/** `12.34 GB-days`, `7,925 GB-days`: storage over time, in decimal gigabytes as a bill counts it. */
export function formatGigabyteDays(byteDays: number): string {
  const value = Math.max(0, byteDays) / 1e9;
  const digits = value >= 100 ? 0 : 2;
  const atLeast = value > 0 && value < 10 ? 2 : 0;
  return `${value.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: atLeast })} GB-days`;
}

/** `Dec 1–8`, `Sep 10 to Dec 8`, `Since Dec 9, 2025`: what a total from `from` to `to` covers. */
export function formatCoverage(from: string | Date, to: string | Date, today = new Date()): string {
  const [first, last] = [dayKey(from), dayKey(to)];
  if (first.slice(0, 4) !== last.slice(0, 4)) {
    const year = (day: string) => `${formatDay(day)}, ${day.slice(0, 4)}`;
    return last === dayKey(today) ? `Since ${year(first)}` : `${year(first)} to ${year(last)}`;
  }
  if (first === last) return formatDay(first);
  if (first.slice(0, 7) === last.slice(0, 7)) return `${formatDay(first)}–${String(Number(last.slice(8)))}`;
  return `${formatDay(first)} to ${formatDay(last)}`;
}

/** A count in full, short from `from` up: `131,043`, `1.3B`, `986M`, `85.1M`; on a phone `68.1K`. */
export function formatBig(value: number, from = 1_000_000): string {
  if (value < from) return value.toLocaleString("en-US");
  // One decimal while there is room for it: `85.1M`, but `986M`.
  const digits = value / 1000 ** Math.floor(Math.log10(value) / 3) >= 100 ? 0 : 1;
  return value.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: digits });
}

/** Watch time with its minutes however long it is, `8,389 h 06 min`, and short past 100,000 hours: `524K h`. */
export function formatPlayed(seconds: number): string {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds) : 0;
  const hours = Math.floor(total / 3600);
  if (hours >= 100_000) return `${formatBig(hours, 0)} h`;
  if (hours >= 100)
    return `${hours.toLocaleString("en-US")} h ${String(Math.floor(total / 60) % 60).padStart(2, "0")} min`;
  return formatWatchTime(total);
}

/** How long one view lasted on average: `46 s`, `3 min 50 s`. */
export function formatPerView(seconds: number): string {
  const total = Math.round(seconds);
  if (total < 60) return `${String(total)} s`;
  return `${String(Math.floor(total / 60))} min ${String(total % 60)} s`;
}

/** `Wed 2`: a day of the last week on a chart's axis. */
export function formatWeekdayShort(day: string | Date): string {
  const date = dayOf(day);
  const weekday = date.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
  return `${weekday} ${String(date.getUTCDate())}`;
}

/** `Dec 2025`: a month on a year's chart. */
export function formatMonth(day: string | Date): string {
  return dayOf(day).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}
