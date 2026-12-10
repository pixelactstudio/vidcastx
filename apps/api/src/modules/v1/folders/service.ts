import { objectStorage } from "@server/lib/object-storage";
import { masterPlaylistUrl } from "@server/modules/v1/playback/urls";

import { and, desc, eq, isNull, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { folders } from "@vidcastx/database/schema/folder-schema";
import { videos } from "@vidcastx/database/schema/video-schema";

type Folder = typeof folders.$inferSelect;

/**
 * Expected rule violations come back as `{ ok: false }` with a message that
 * is safe to show; anything thrown is unexpected and becomes a generic 500
 * in the app's onError hook (logged there with its stack).
 */
type FolderResult = { ok: true; folder: Folder } | { ok: false; error: string };

type FolderRow = Pick<
  Folder,
  "id" | "name" | "parentId" | "visibility" | "color" | "coverImageUrl" | "pinned" | "createdAt" | "updatedAt"
>;

/** Public folder shape — explicit allowlist; orgId and createdById stay internal. */
export function presentFolder(folder: Folder) {
  return {
    id: folder.id,
    name: folder.name,
    parentId: folder.parentId,
    visibility: folder.visibility,
    color: folder.color,
    coverImageUrl: folder.coverImageUrl,
    description: folder.description,
    pinned: folder.pinned,
    defaultVideoPrivate: folder.defaultVideoPrivate,
    createdAt: folder.createdAt,
    updatedAt: folder.updatedAt,
  };
}

type FolderSummaryRow = FolderRow & { videoCount: number; subfolderCount: number };

interface VideoSummaryRow {
  id: string;
  title: string;
  folderId: string | null;
  visibility: "private" | "public";
  pinned: boolean;
  duration: number | null;
  views: number;
  status: typeof videos.$inferSelect.status;
  playbackId: string;
  playbackPolicy: typeof videos.$inferSelect.playbackPolicy;
  createdAt: Date;
  updatedAt: Date;
  thumbnailUrl: string | null;
  previewUrl: string | null;
  playbackUrl: string | null;
}

const folderSummaryCols = {
  id: folders.id,
  name: folders.name,
  parentId: folders.parentId,
  visibility: folders.visibility,
  color: folders.color,
  coverImageUrl: folders.coverImageUrl,
  pinned: folders.pinned,
  createdAt: folders.createdAt,
  updatedAt: folders.updatedAt,
};

async function getDescendantIds(folderId: string, orgId: string): Promise<string[]> {
  const res = await db.execute<{ id: string }>(
    sql`
      WITH RECURSIVE descendants AS (
        SELECT id FROM "folder" WHERE parent_id = ${folderId} AND org_id = ${orgId}
        UNION ALL
        SELECT f.id FROM "folder" f
        JOIN descendants d ON f.parent_id = d.id
        WHERE f.org_id = ${orgId}
      )
      SELECT id FROM descendants
    `,
  );
  return res.rows.map((r) => r.id);
}

export const FolderService = {
  async getByIdIfOwner(folderId: string, orgId: string): Promise<Folder | null> {
    const row = await db.query.folders.findFirst({
      where: and(eq(folders.id, folderId), eq(folders.orgId, orgId)),
    });
    return row ?? null;
  },

  async getAncestors(folderId: string | null, orgId: string): Promise<Pick<Folder, "id" | "name" | "parentId">[]> {
    if (!folderId) return [];
    const rows = await db.execute<
      Pick<
        Folder,
        | "id"
        | "name"
        | "parentId"
        | "orgId"
        | "visibility"
        | "color"
        | "coverImageUrl"
        | "pinned"
        | "createdAt"
        | "updatedAt"
      > & { depth: number }
    >(
      sql`
        WITH RECURSIVE ancestors AS (
          SELECT id, name, parent_id AS "parentId", org_id AS "orgId", visibility, color,
                 cover_image_url AS "coverImageUrl", pinned, created_at AS "createdAt", updated_at AS "updatedAt",
                 0 AS depth
          FROM "folder"
          WHERE id = ${folderId} AND org_id = ${orgId}
          UNION ALL
          SELECT f.id, f.name, f.parent_id, f.org_id, f.visibility, f.color,
                 f.cover_image_url, f.pinned, f.created_at, f.updated_at,
                 a.depth + 1
          FROM "folder" f
          JOIN ancestors a ON f.id = a."parentId"
          WHERE f.org_id = ${orgId}
        )
        SELECT * FROM ancestors ORDER BY depth DESC
      `,
    );
    return rows.rows.map((r) => ({ id: r.id, name: r.name, parentId: r.parentId }));
  },

  async listChildFolders(orgId: string, parentId: string | null): Promise<FolderSummaryRow[]> {
    const rows = await db
      .select({
        ...folderSummaryCols,
        // The outer table is referenced by its literal name: drizzle renders
        // ${folders.id} unqualified, which binds to the inner table instead.
        videoCount: sql<number>`(SELECT count(*)::int FROM "video" v WHERE v.folder_id = "folder"."id" AND v.org_id = ${orgId} AND v.deleted_at IS NULL)`,
        subfolderCount: sql<number>`(SELECT count(*)::int FROM "folder" c WHERE c.parent_id = "folder"."id" AND c.org_id = ${orgId})`,
      })
      .from(folders)
      .where(
        and(eq(folders.orgId, orgId), parentId === null ? isNull(folders.parentId) : eq(folders.parentId, parentId)),
      )
      .orderBy(desc(folders.updatedAt));
    return rows;
  },

  async listChildVideos(orgId: string, parentId: string | null): Promise<VideoSummaryRow[]> {
    const rows = await db.query.videos.findMany({
      columns: {
        id: true,
        title: true,
        folderId: true,
        visibility: true,
        pinned: true,
        duration: true,
        views: true,
        status: true,
        playbackId: true,
        playbackPolicy: true,
        createdAt: true,
        updatedAt: true,
      },
      where: and(
        eq(videos.orgId, orgId),
        isNull(videos.deletedAt),
        parentId === null ? isNull(videos.folderId) : eq(videos.folderId, parentId),
      ),
      orderBy: [desc(videos.createdAt)],
      with: {
        assets: {
          columns: { type: true, storageKey: true },
        },
      },
    });

    return Promise.all(
      rows.map(async (v) => {
        const assetMap = new Map(v.assets.map((a) => [a.type, a]));
        const thumb = assetMap.get("thumbnail");
        const preview = assetMap.get("preview_gif");
        const [thumbnailUrl, previewUrl] = await Promise.all([
          thumb ? objectStorage().signedGetUrl(thumb.storageKey) : Promise.resolve(null),
          preview ? objectStorage().signedGetUrl(preview.storageKey) : Promise.resolve(null),
        ]);
        const playbackUrl = assetMap.has("hls_playlist") ? masterPlaylistUrl(v.playbackId) : null;
        const { assets: _assets, ...rest } = v;
        return { ...rest, thumbnailUrl, previewUrl, playbackUrl };
      }),
    );
  },

  async browse(orgId: string, parentId: string | null) {
    const [folder, ancestors, children, childVideos] = await Promise.all([
      parentId ? FolderService.getByIdIfOwner(parentId, orgId) : Promise.resolve(null),
      FolderService.getAncestors(parentId, orgId),
      FolderService.listChildFolders(orgId, parentId),
      FolderService.listChildVideos(orgId, parentId),
    ]);

    const pinnedFolders = children.filter((f) => f.pinned);
    const unpinnedFolders = children.filter((f) => !f.pinned);
    const pinnedVideos = childVideos.filter((v) => v.pinned);
    const unpinnedVideos = childVideos.filter((v) => !v.pinned);

    return {
      folder: folder ? presentFolder(folder) : null,
      ancestors,
      folders: unpinnedFolders,
      videos: unpinnedVideos,
      pinnedFolders,
      pinnedVideos,
    };
  },

  async create(
    orgId: string,
    userId: string | null,
    input: {
      name: string;
      parentId?: string | null;
      visibility: "private" | "public";
      color: string;
      coverImageUrl?: string | null;
      description?: string | null;
      pinned: boolean;
      defaultVideoPrivate: boolean;
    },
  ): Promise<FolderResult> {
    if (input.parentId) {
      const parent = await FolderService.getByIdIfOwner(input.parentId, orgId);
      if (!parent) return { ok: false, error: "Parent folder not found" };
    }
    const [folder] = await db
      .insert(folders)
      .values({
        orgId,
        createdById: userId,
        name: input.name,
        parentId: input.parentId ?? null,
        visibility: input.visibility,
        color: input.color,
        coverImageUrl: input.coverImageUrl ?? null,
        description: input.description ?? null,
        pinned: input.pinned,
        defaultVideoPrivate: input.defaultVideoPrivate,
      })
      .returning();
    if (!folder) throw new Error(`Insert of folder in org ${orgId} returned no row`);
    return { ok: true, folder };
  },

  async update(
    folderId: string,
    orgId: string,
    patch: Partial<{
      name: string;
      parentId: string | null;
      visibility: "private" | "public";
      color: string;
      coverImageUrl: string | null;
      description: string | null;
      pinned: boolean;
      defaultVideoPrivate: boolean;
    }>,
  ): Promise<FolderResult | null> {
    if (patch.parentId) {
      if (patch.parentId === folderId) return { ok: false, error: "Folder cannot be its own parent" };
      const descendants = await getDescendantIds(folderId, orgId);
      if (descendants.includes(patch.parentId)) {
        return { ok: false, error: "Cannot move folder into its own descendant" };
      }
      const parent = await FolderService.getByIdIfOwner(patch.parentId, orgId);
      if (!parent) return { ok: false, error: "Parent folder not found" };
    }
    const [updated] = await db
      .update(folders)
      .set(patch)
      .where(and(eq(folders.id, folderId), eq(folders.orgId, orgId)))
      .returning();
    return updated ? { ok: true, folder: updated } : null;
  },

  /**
   * Delete the folder and its subfolders (cascade). Their videos move to
   * the library root; returns those videos' ids (for `video.updated`), or
   * null when there was no such folder.
   */
  async delete(folderId: string, orgId: string): Promise<string[] | null> {
    return db.transaction(async (tx) => {
      const moved = await tx.execute<{ id: string }>(sql`
        WITH RECURSIVE tree AS (
          SELECT ${folders.id} AS id FROM ${folders} WHERE ${folders.id} = ${folderId} AND ${folders.orgId} = ${orgId}
          UNION ALL
          SELECT f.id FROM ${folders} f JOIN tree ON f.parent_id = tree.id
        )
        SELECT v.id FROM ${videos} v WHERE v.folder_id IN (SELECT id FROM tree) AND v.org_id = ${orgId}`);
      const [deleted] = await tx
        .delete(folders)
        .where(and(eq(folders.id, folderId), eq(folders.orgId, orgId)))
        .returning({ id: folders.id });
      return deleted ? moved.rows.map((row) => row.id) : null;
    });
  },
};
