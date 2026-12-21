import { objectStorage } from "@server/lib/object-storage";
import { avatarPrefix } from "@server/modules/v1/profile-photo/service";

import { softDeletePurgeCutoff } from "@vidcastx/auth";
import { and, asc, eq, isNotNull, lt, notExists } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { organization, user, verification } from "@vidcastx/database/schema/auth-schema";
import { organizationSettings } from "@vidcastx/database/schema/organization-settings-schema";
import { videos } from "@vidcastx/database/schema/video-schema";

/** Users or organizations removed per purge run, oldest deletion first. */
export const ACCOUNT_PURGE_BATCH = 100;

/** Every bucket prefix that holds an organization's files (see the storage layout docs). */
const ORGANIZATION_PREFIXES = ["raw", "processed", "thumbnails", "previews", "audio", "storyboards", "captions"];

export function organizationStoragePrefixes(orgId: string): string[] {
  return ORGANIZATION_PREFIXES.map((kind) => `${kind}/${orgId}/`);
}

/**
 * Erase an organization past its grace period: every file in the bucket
 * first, so a storage failure leaves the row for the next run, then the row,
 * which cascades to its videos, folders, live streams, keys, webhooks,
 * members and invitations.
 */
async function eraseOrganization(orgId: string): Promise<void> {
  const storage = objectStorage();
  await Promise.all(organizationStoragePrefixes(orgId).map(async (prefix) => storage.deletePrefix(prefix)));
  await db.delete(organization).where(eq(organization.id, orgId));
}

/**
 * Erase an account past its grace period. The row cascades to its sessions
 * (with their IP addresses and user agents), sign-in methods (with OAuth
 * tokens), memberships and the invitations it sent; uploads and keys it made
 * keep their organization and lose the reference. Pending password resets go
 * too. The email address can then sign up again.
 */
async function eraseUser(userId: string): Promise<void> {
  // Storage first, as for organizations: a failure leaves the row for the next run.
  await objectStorage().deletePrefix(avatarPrefix(userId));
  await db.transaction(async (tx) => {
    await tx.delete(verification).where(eq(verification.value, userId));
    await tx.delete(user).where(eq(user.id, userId));
  });
}

async function purgeEach(ids: string[], kind: string, erase: (id: string) => Promise<void>): Promise<number> {
  let erased = 0;
  for (const id of ids) {
    try {
      await erase(id);
      erased += 1;
      console.warn(`[Purge] Erased ${kind} ${id} after its grace period`);
    } catch (error) {
      console.error(`[Purge] Failed to erase ${kind} ${id}`, error);
    }
  }
  return erased;
}

/** Erase organizations deleted more than the grace period ago. Returns how many. */
export async function purgeDeletedOrganizations(now: Date, limit = ACCOUNT_PURGE_BATCH): Promise<number> {
  const due = await db
    .select({ id: organization.id })
    .from(organization)
    .where(
      and(
        isNotNull(organization.deletedAt),
        lt(organization.deletedAt, softDeletePurgeCutoff(now)),
        // A legal hold (MKT-18) on the organization, or on any of its videos, keeps it until lifted.
        notExists(
          db
            .select({ orgId: organizationSettings.orgId })
            .from(organizationSettings)
            .where(and(eq(organizationSettings.orgId, organization.id), isNotNull(organizationSettings.legalHoldAt))),
        ),
        notExists(
          db
            .select({ id: videos.id })
            .from(videos)
            .where(and(eq(videos.orgId, organization.id), isNotNull(videos.legalHoldAt))),
        ),
      ),
    )
    .orderBy(asc(organization.deletedAt))
    .limit(limit);
  return purgeEach(
    due.map((row) => row.id),
    "organization",
    eraseOrganization,
  );
}

/** Erase accounts deleted more than the grace period ago. Returns how many. */
export async function purgeDeletedUsers(now: Date, limit = ACCOUNT_PURGE_BATCH): Promise<number> {
  const due = await db
    .select({ id: user.id })
    .from(user)
    .where(and(isNotNull(user.deletedAt), lt(user.deletedAt, softDeletePurgeCutoff(now))))
    .orderBy(asc(user.deletedAt))
    .limit(limit);
  return purgeEach(
    due.map((row) => row.id),
    "user",
    eraseUser,
  );
}
