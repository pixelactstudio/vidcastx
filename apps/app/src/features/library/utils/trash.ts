/** Days a trashed video stays restorable. Mirrors the API's purge job (`TRASH_RETENTION_DAYS`). */
export const TRASH_RETENTION_DAYS = 30;

const DAY_MS = 86_400_000;

/** Whole days left before the purge job deletes a video trashed at `deletedAt`, never below zero. */
export function daysUntilPurge(deletedAt: Date | string, now: number): number {
  const purgeAt = new Date(deletedAt).getTime() + TRASH_RETENTION_DAYS * DAY_MS;
  return Math.max(0, Math.ceil((purgeAt - now) / DAY_MS));
}

/** `Deleted in 12 days`, `Deleted tomorrow`, or `Deleted today` once the purge is due. */
export function purgeLabel(deletedAt: Date | string, now: number): string {
  const days = daysUntilPurge(deletedAt, now);
  if (days <= 0) return "Deleted today";
  if (days === 1) return "Deleted tomorrow";
  return `Deleted in ${String(days)} days`;
}
