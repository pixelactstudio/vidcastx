/**
 * Soft delete of users and organizations. `deletedAt` holds the moment the
 * deletion was requested, as it does on videos; the purge is due once the
 * grace period has passed since then.
 */

/** Days between a deletion request and the purge. Users and organizations share it. */
export const SOFT_DELETE_GRACE_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Records deleted before this instant are due for the purge. */
export function softDeletePurgeCutoff(now: Date): Date {
  return new Date(now.getTime() - SOFT_DELETE_GRACE_DAYS * DAY_MS);
}

/** When a record deleted at `deletedAt` is purged. */
export function purgeDate(deletedAt: Date): Date {
  return new Date(deletedAt.getTime() + SOFT_DELETE_GRACE_DAYS * DAY_MS);
}

/** Whether a record deleted at `deletedAt` is past its grace period at `now`. */
export function isPastGracePeriod(deletedAt: Date, now: Date): boolean {
  return deletedAt.getTime() <= softDeletePurgeCutoff(now).getTime();
}
