import { sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";

/**
 * The folders a person limited to some folders may see: the folders they
 * were granted and every folder inside them. A limited person whose folders
 * were all deleted gets an empty list: they see nothing, never everything.
 */
export async function grantedFolderScope(userId: string, orgId: string): Promise<string[]> {
  const rows = await db.execute<{ id: string }>(sql`
    WITH RECURSIVE scope AS (
      SELECT f.id FROM "folder" f
      JOIN "member_folder_access" g ON g.folder_id = f.id
      WHERE g.user_id = ${userId} AND g.org_id = ${orgId} AND f.org_id = ${orgId}
      UNION
      SELECT child.id FROM "folder" child JOIN scope ON child.parent_id = scope.id
    )
    SELECT id FROM scope
  `);
  return rows.rows.map((row) => row.id);
}

/**
 * Whether something in `folderId` (null: the root) is within `scope` (null:
 * the whole library). The root belongs to no folder, so a limited person
 * never sees it.
 */
export function inFolderScope(scope: readonly string[] | null, folderId: string | null): boolean {
  return scope === null || (folderId !== null && scope.includes(folderId));
}

/** The refusal for creating something outside the caller's folders. */
export const OUTSIDE_FOLDER_SCOPE = "You can add videos only to the folders you have access to; choose one of them";
