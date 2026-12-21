/**
 * Invitations limited to chosen folders. The invitation keeps the folder IDs
 * (`folder_ids`, comma separated; null: the whole library), and accepting it
 * gives the new member that folder access. The stored form is what the API's
 * folder access reads: `member.folder_restricted` and `member_folder_access`.
 */
import { APIError } from "better-auth";

import { and, eq, inArray, isNotNull, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { memberFolderAccess } from "@vidcastx/database/schema/access-schema";
import { invitation, member } from "@vidcastx/database/schema/auth-schema";
import { folders } from "@vidcastx/database/schema/folder-schema";

const MAX_INVITED_FOLDERS = 200;
/** Owners and admins always see everything. */
const LIMITABLE_ROLES = new Set(["member", "viewer"]);

function folderIdsOf(value: string): string[] {
  return [...new Set(value.split(",").filter(Boolean))];
}

async function foldersOf(organizationId: string, ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await db
    .select({ id: folders.id })
    .from(folders)
    .where(and(eq(folders.orgId, organizationId), inArray(folders.id, ids)));
  return rows.map((row) => row.id);
}

/** Refuses a folder limit on an owner or admin, or on folders that are not the organization's. */
export async function assertInvitableFolders(organizationId: string, role: string, folderIds: unknown): Promise<void> {
  if (typeof folderIds !== "string") return;
  if (!role.split(",").every((name) => LIMITABLE_ROLES.has(name))) {
    throw new APIError("BAD_REQUEST", { message: "Only members and viewers can be limited to folders" });
  }
  const ids = folderIdsOf(folderIds);
  if (ids.length > MAX_INVITED_FOLDERS) {
    throw new APIError("BAD_REQUEST", { message: `Choose at most ${String(MAX_INVITED_FOLDERS)} folders` });
  }
  const found = await foldersOf(organizationId, ids);
  if (found.length !== ids.length) throw new APIError("BAD_REQUEST", { message: "Folder not found" });
}

/**
 * Gives the member who accepted `invitationId` its folder limit. Folders
 * deleted since are left out; with none left they see nothing, never everything.
 */
export async function limitToInvitedFolders(
  invitationId: string,
  joined: { organizationId: string; userId: string },
): Promise<void> {
  const [row] = await db
    .select({ folderIds: invitation.folderIds })
    .from(invitation)
    .where(eq(invitation.id, invitationId))
    .limit(1);
  if (typeof row?.folderIds !== "string") return;
  const { organizationId: orgId, userId } = joined;
  const ids = await foldersOf(orgId, folderIdsOf(row.folderIds));
  await db.transaction(async (tx) => {
    await tx
      .update(member)
      .set({ folderRestricted: true })
      .where(and(eq(member.organizationId, orgId), eq(member.userId, userId)));
    if (ids.length === 0) return;
    await tx
      .insert(memberFolderAccess)
      .values(ids.map((folderId) => ({ orgId, userId, folderId })))
      .onConflictDoNothing();
  });
}

/**
 * Whether a live invitation limits this address to folders. Joining by email
 * domain would give the whole library first, so the invitation goes ahead of it.
 */
export async function hasFolderLimitedInvitation(organizationId: string, email: string, now: Date): Promise<boolean> {
  const [row] = await db
    .select({ id: invitation.id })
    .from(invitation)
    .where(
      and(
        eq(invitation.organizationId, organizationId),
        eq(sql`lower(${invitation.email})`, email.toLowerCase()),
        eq(invitation.status, "pending"),
        isNotNull(invitation.folderIds),
        sql`${invitation.expiresAt} > ${now.toISOString()}::timestamp`,
      ),
    )
    .limit(1);
  return row !== undefined;
}
