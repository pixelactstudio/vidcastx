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

/** Whole days left before the purge job deletes a video trashed at `deletedAt`, never below zero. */
export function daysUntilPurge(deletedAt: Date | string, now: number, retentionDays = TRASH_RETENTION_DAYS): number {
  return Math.max(0, Math.ceil((purgeDate(deletedAt, retentionDays).getTime() - now) / DAY_MS));
}

/** `in 12 days`, `Tomorrow`, or `Today` once the purge is due: the "Deleted for good" column. */
export function purgeLabel(deletedAt: Date | string, now: number, retentionDays = TRASH_RETENTION_DAYS): string {
  const days = daysUntilPurge(deletedAt, now, retentionDays);
  if (days <= 0) return "Today";
  if (days === 1) return "Tomorrow";
  return `in ${String(days)} days`;
}

export type PurgeUrgency = "none" | "soon" | "last-day";

/** How close a trashed video is to its end: within a week is soon. */
export function purgeUrgency(
  deletedAt: Date | string,
  now: number,
  retentionDays = TRASH_RETENTION_DAYS,
): PurgeUrgency {
  const days = daysUntilPurge(deletedAt, now, retentionDays);
  if (days <= 1) return "last-day";
  return days <= 7 ? "soon" : "none";
}
