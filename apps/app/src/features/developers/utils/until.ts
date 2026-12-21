const MINUTE_MS = 60_000;

/** `in 59 min`, `in 3 h`, `in 2 days`: how long until a time that is still ahead. */
export function formatUntil(value: Date | string, now: number): string {
  const minutes = Math.max(1, Math.round((new Date(value).getTime() - now) / MINUTE_MS));
  if (minutes < 60) return `in ${String(minutes)} min`;
  if (minutes < 24 * 60) return `in ${String(Math.round(minutes / 60))} h`;
  const days = Math.round(minutes / (24 * 60));
  return `in ${String(days)} ${days === 1 ? "day" : "days"}`;
}
