import type { Principal } from "@server/auth/principal";
import { canEditVideo } from "@server/auth/principal";

import type { videos } from "@vidcastx/database/schema/video-schema";

import { DEFAULT_TRASH_RETENTION_DAYS, loadOrganizationSettings } from "../organization-settings/service";

type VideoRow = Pick<typeof videos.$inferSelect, "uploaderId" | "deletedAt" | "legalHoldAt">;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Days the organization's trash keeps videos; null when it never deletes them (0 days, or a legal hold). */
async function trashDays(orgId: string): Promise<number | null> {
  const settings = await loadOrganizationSettings(orgId);
  const days = settings.trashRetentionDays ?? DEFAULT_TRASH_RETENTION_DAYS;
  return days > 0 && settings.legalHoldAt === null ? days : null;
}

/**
 * What a list or a video page says to this caller beyond the video itself: whether they may change
 * it, and when the trash deletes it for good (the rule of `purgeExpiredTrash`).
 */
export async function callerFields(principal: Pick<Principal, "orgId" | "role" | "userId">, rows: VideoRow[]) {
  const days = rows.some((row) => row.deletedAt !== null) ? await trashDays(principal.orgId) : null;
  return (row: VideoRow) => ({
    canEdit: canEditVideo(principal, row),
    deletesAt:
      row.deletedAt !== null && row.legalHoldAt === null && days !== null
        ? new Date(row.deletedAt.getTime() + days * DAY_MS)
        : null,
  });
}
