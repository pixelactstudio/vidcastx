/** Days a trashed video stays restorable when neither the organization nor the server changed it (the API's default). */
export const TRASH_RETENTION_DAYS = 30;

const DAY_MS = 86_400_000;

/** The organization's retention, or the server's default it falls back to; 30 days until the settings load. */
export function trashRetentionDays(
  settings: { trashRetentionDays: number | null; instanceDefaults: { trashRetentionDays: number } } | undefined,
): number {
  if (!settings) return TRASH_RETENTION_DAYS;
  return settings.trashRetentionDays ?? settings.instanceDefaults.trashRetentionDays;
}

/** When the purge job deletes a video trashed at `deletedAt`. */
export function purgeDate(deletedAt: Date | string, retentionDays = TRASH_RETENTION_DAYS): Date {
  return new Date(new Date(deletedAt).getTime() + retentionDays * DAY_MS);
}

/** Whole days left until `deletesAt`, never below zero. */
function daysUntil(deletesAt: Date | string, now: number): number {
  return Math.max(0, Math.ceil((new Date(deletesAt).getTime() - now) / DAY_MS));
}

/** Whole days left before a video trashed at `deletedAt` is deleted for good, never below zero. */
export function daysUntilPurge(deletedAt: Date | string, now: number, retentionDays = TRASH_RETENTION_DAYS): number {
  return daysUntil(purgeDate(deletedAt, retentionDays), now);
}

/**
 * What is left of a trashed video's time: `In 12 days`, `Tomorrow`, or `Today` once the purge is due.
 * `deletesAt` comes from the API; `null` means nothing deletes it (on hold, or the trash keeps everything).
 */
export function purgeLabel(deletesAt: Date | string | null, now: number): string {
  if (deletesAt === null) return "Not scheduled";
  const days = daysUntil(deletesAt, now);
  if (days <= 0) return "Today";
  if (days === 1) return "Tomorrow";
  return `In ${days.toLocaleString("en-US")} days`;
}

/** The last day: what the trash marks in red. */
export function isLastDay(deletesAt: Date | string | null, now: number): boolean {
  return deletesAt !== null && daysUntil(deletesAt, now) <= 1;
}
