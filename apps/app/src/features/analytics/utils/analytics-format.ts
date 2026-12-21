/** `45 s`, `12 min`, `3 h 05 min`: watch time at a glance. */
export function formatWatchTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0 s";
  const total = Math.round(seconds);
  if (total < 60) return `${String(total)} s`;
  const minutes = Math.floor(total / 60);
  if (minutes < 60) return `${String(minutes)} min`;
  const hours = Math.floor(minutes / 60);
  return `${hours.toLocaleString("en-US")} h ${String(minutes % 60).padStart(2, "0")} min`;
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

/** `1,234`. */
export function formatCount(count: number): string {
  return count.toLocaleString("en-US");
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

/** `Dec 9` for a `YYYY-MM-DD` day, read as UTC like the API counts it. */
export function formatDay(day: string | Date): string {
  // The API sends `YYYY-MM-DD`; Eden hands it over as a Date at UTC midnight.
  const date = typeof day === "string" ? new Date(`${day}T00:00:00Z`) : day;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/** `12.34 GB-days`: storage over time, in decimal gigabytes as a bill counts it. */
export function formatGigabyteDays(byteDays: number): string {
  const value = Math.max(0, byteDays) / 1e9;
  return `${value.toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: value > 0 && value < 10 ? 2 : 0 })} GB-days`;
}
