import { and, asc, eq, inArray, notInArray } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { memberFolderAccess } from "@vidcastx/database/schema/access-schema";
import { member, user } from "@vidcastx/database/schema/auth-schema";
import { folders } from "@vidcastx/database/schema/folder-schema";

const LIMITABLE_ROLES = ["member", "viewer"];

/** The folder access the controller presents and the audit log records. */
export interface FolderAccess {
  userId: string;
  name: string;
  email: string;
  role: string;
  restricted: boolean;
  folders: { id: string; name: string }[];
}

/** The folders each of these people was given, by name. */
export async function folderGrants(orgId: string, userIds: string[]) {
  if (userIds.length === 0) return [];
  return db
    .select({ userId: memberFolderAccess.userId, id: folders.id, name: folders.name })
    .from(memberFolderAccess)
    .innerJoin(folders, eq(folders.id, memberFolderAccess.folderId))
    .where(and(eq(memberFolderAccess.orgId, orgId), inArray(memberFolderAccess.userId, userIds)))
    .orderBy(asc(folders.name));
}

async function membersOf(orgId: string, userId?: string) {
  return db
    .select({
      userId: member.userId,
      name: user.name,
      email: user.email,
      role: member.role,
      restricted: member.folderRestricted,
    })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(
      and(
        eq(member.organizationId, orgId),
        inArray(member.role, LIMITABLE_ROLES),
        userId ? eq(member.userId, userId) : undefined,
      ),
    )
    .orderBy(asc(user.name));
}

async function present(orgId: string, rows: Awaited<ReturnType<typeof membersOf>>): Promise<FolderAccess[]> {
  const grants = await folderGrants(
    orgId,
    rows.map((row) => row.userId),
  );
  return rows.map((row) => ({
    ...row,
    folders: grants.filter((grant) => grant.userId === row.userId).map(({ id, name }) => ({ id, name })),
  }));
}

export type SetFolderAccessResult = { ok: true; access: FolderAccess } | { ok: false; code: 400 | 404; error: string };

export const FolderAccessService = {
  /** Every member and viewer, with whether they are limited to folders and which (MKT-16). */
  async list(orgId: string): Promise<FolderAccess[]> {
    return present(orgId, await membersOf(orgId));
  },

  /** Every folder of the organization, by name: what a member can be limited to. */
  async folders(orgId: string) {
    return db
      .select({ id: folders.id, name: folders.name, parentId: folders.parentId })
      .from(folders)
      .where(eq(folders.orgId, orgId))
      .orderBy(asc(folders.name));
  },

  /**
   * Limit a member or viewer to some folders, or give them the whole library
   * back. Owners and admins cannot be limited. The flag and the grants change
   * in one transaction.
   */
  async set(
    orgId: string,
    userId: string,
    change: { restricted: boolean; folderIds: string[] },
    grantedBy: string | null,
  ): Promise<SetFolderAccessResult> {
    const [target] = await membersOf(orgId, userId);
    if (!target) {
      return { ok: false, code: 404, error: "No member or viewer with that ID; owners and admins see every folder" };
    }
    const folderIds = change.restricted ? change.folderIds : [];
    if (folderIds.length > 0) {
      const found = await db
        .select({ id: folders.id })
        .from(folders)
        .where(and(eq(folders.orgId, orgId), inArray(folders.id, folderIds)));
      if (found.length !== folderIds.length) return { ok: false, code: 400, error: "Folder not found" };
    }

    await db.transaction(async (tx) => {
      await tx
        .update(member)
        .set({ folderRestricted: change.restricted })
        .where(and(eq(member.organizationId, orgId), eq(member.userId, userId)));
      await tx
        .delete(memberFolderAccess)
        .where(
          and(
            eq(memberFolderAccess.orgId, orgId),
            eq(memberFolderAccess.userId, userId),
            folderIds.length > 0 ? notInArray(memberFolderAccess.folderId, folderIds) : undefined,
          ),
        );
      if (folderIds.length > 0) {
        await tx
          .insert(memberFolderAccess)
          .values(folderIds.map((folderId) => ({ orgId, userId, folderId, grantedBy })))
          .onConflictDoNothing();
      }
    });

    const [access] = await present(orgId, await membersOf(orgId, userId));
    return access ? { ok: true, access } : { ok: false, code: 404, error: "Member not found" };
  },
};
