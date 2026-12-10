import { t } from "elysia";

const FolderRef = t.Object({ id: t.String(), name: t.String() });

/** A member or viewer and the folders they are limited to. Owners and admins are never listed: they see everything. */
export const FolderAccessEntry = t.Object({
  userId: t.String(),
  name: t.String(),
  email: t.String(),
  role: t.String({ description: "`member` or `viewer`" }),
  restricted: t.Boolean({
    description: "Limited to `folders` (and the folders inside them); false sees the whole library",
  }),
  folders: t.Array(FolderRef),
});

export const FolderAccessListResponse = t.Object({
  members: t.Array(FolderAccessEntry),
  folders: t.Array(t.Object({ id: t.String(), name: t.String(), parentId: t.Nullable(t.String()) }), {
    description: "Every folder of the organization, to choose from",
  }),
});

export const FolderAccessUserParam = t.Object({ userId: t.String({ minLength: 1, maxLength: 100 }) });

export const SetFolderAccessBody = t.Object({
  restricted: t.Boolean({ description: "false gives the whole library back and clears the folders" }),
  folderIds: t.Array(t.String({ pattern: "^fld_" }), { maxItems: 200, uniqueItems: true }),
});

export const ErrorResponse = t.Object({ error: t.String() });
