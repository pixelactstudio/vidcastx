import type { Principal } from "@server/auth/principal";
import type { SQL } from "@vidcastx/database";
import { canEdit, canEditVideo } from "@server/auth/principal";
import { masterPlaylistUrl } from "@server/modules/v1/playback/urls";
import { shownTo } from "@server/modules/v1/videos/folder-filter";
import { stillUrl, toFailureCode, toFailureReason } from "@server/modules/v1/videos/presenter";
import { VideoService } from "@server/modules/v1/videos/service";

import { and, asc, count, desc, eq, ilike, inArray, isNull, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { folders } from "@vidcastx/database/schema/folder-schema";
import { videos } from "@vidcastx/database/schema/video-schema";

import type { BrowseCursor, BrowseSort, BrowseStatusFilter } from "./browse-cursor";
import { encodeBrowseCursor } from "./browse-cursor";

type Folder = typeof folders.$inferSelect;
type VideoStatus = typeof videos.$inferSelect.status;

const STATUS_GROUPS: Record<Exclude<BrowseStatusFilter, "all">, VideoStatus[]> = {
  ready: ["ready"],
  processing: ["uploaded", "queued", "dispatched", "processing"],
  failed: ["failed"],
};

/** What to list of a folder's videos: a page size (0 lists none), sort, filters and the cursor. */
export interface BrowseVideosQuery {
  limit: number;
  sort: BrowseSort;
  status: BrowseStatusFilter;
  q?: string;
  cursor?: BrowseCursor;
}

/** Who browses: their role decides what they may change. */
type BrowseCaller = Pick<Principal, "orgId" | "role" | "userId" | "folderIds">;

/** The column each sort orders by (after pinned first), and its direction. */
const SORT_ORDER: Record<BrowseSort, { key: SQL; ascending: boolean; cast: (value: string) => SQL }> = {
  newest: { key: sql`${videos.createdAt}`, ascending: false, cast: (value) => sql`${value}::timestamp` },
  oldest: { key: sql`${videos.createdAt}`, ascending: true, cast: (value) => sql`${value}::timestamp` },
  name: { key: sql`lower(${videos.title})`, ascending: true, cast: (value) => sql`${value}` },
  views: { key: sql`${videos.views}`, ascending: false, cast: (value) => sql`${value}::int` },
  // Videos without a duration yet (still processing) sort last.
  duration: { key: sql`coalesce(${videos.duration}, -1)`, ascending: false, cast: (value) => sql`${value}::int` },
};

/** Rows after the cursor in the order `listChildVideos` uses (pinned desc, key, id). */
function afterCursor(cursor: BrowseCursor): SQL {
  const order = SORT_ORDER[cursor.sort];
  const beyond = sql.raw(order.ascending ? ">" : "<");
  const value = order.cast(cursor.value);
  return sql`(${videos.pinned} < ${cursor.pinned} OR (${videos.pinned} = ${cursor.pinned} AND (${order.key} ${beyond} ${value} OR (${order.key} = ${value} AND ${videos.id} ${beyond} ${cursor.id}))))`;
}

/** Escape LIKE wildcards so a search for `50%` matches the text, not a pattern. */
function escapeLike(text: string): string {
  return text.replaceAll(/[\\%_]/g, (match) => `\\${match}`);
}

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

type FolderSummaryRow = FolderRow & { videoCount: number; totalVideoCount: number; subfolderCount: number };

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

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Serializes changes to an organization's folder tree (moves and deletes)
 * for the rest of the transaction, so two concurrent moves cannot each pass
 * the cycle check and together make a loop.
 */
async function lockFolderTree(tx: Transaction, orgId: string): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('folder_tree'), hashtext(${orgId}))`);
}

/** What deleting a folder did, or why it did not. */
export type FolderDeleteResult =
  | {
      ok: true;
      movedTo: string | null;
      movedFolders: number;
      movedVideos: number;
      /** Every video that moved, trashed ones included, for `video.updated`. */
      movedVideoIds: string[];
    }
  | { ok: false; reason: "not_found" }
  | { ok: false; reason: "not_empty"; folders: number; videos: number };

async function getDescendantIds(tx: Transaction, folderId: string, orgId: string): Promise<string[]> {
  const res = await tx.execute<{ id: string }>(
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

/** `shownTo` for the raw queries that count a folder's videos as `v`: folders themselves are already limited. */
function shownInFolder({ role }: BrowseCaller): SQL {
  return canEdit(role) ? sql`` : sql` AND v.status <> 'draft'`;
}

/** Videos the caller is shown in each of these folders and everything below it; folders without any are absent. */
async function totalVideoCounts(caller: BrowseCaller, folderIds: string[]): Promise<Map<string, number>> {
  if (folderIds.length === 0) return new Map();
  const { orgId } = caller;
  const result = await db.execute<{ root: string; count: number }>(sql`
    WITH RECURSIVE tree AS (
      SELECT f.id AS root, f.id FROM "folder" f
      WHERE f.org_id = ${orgId} AND f.id IN (${sql.join(
        folderIds.map((id) => sql`${id}`),
        sql`, `,
      )})
      UNION ALL
      SELECT tree.root, child.id FROM "folder" child JOIN tree ON child.parent_id = tree.id
      WHERE child.org_id = ${orgId}
    )
    SELECT tree.root, count(*)::int AS count
    FROM tree JOIN "video" v ON v.folder_id = tree.id
    WHERE v.org_id = ${orgId} AND v.deleted_at IS NULL AND v.replaces_video_id IS NULL${shownInFolder(caller)}
    GROUP BY tree.root`);
  return new Map(result.rows.map((row) => [row.root, row.count]));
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

  async listChildFolders(caller: BrowseCaller, parentId: string | null): Promise<FolderSummaryRow[]> {
    return FolderService.listFoldersWhere(
      caller,
      parentId === null ? isNull(folders.parentId) : eq(folders.parentId, parentId),
    );
  },

  /**
   * What someone limited to some folders sees at the top of the library:
   * the folders of their scope whose parent is outside it, and no videos.
   */
  async browseScopeRoot(caller: BrowseCaller, scope: readonly string[]) {
    const all = scope.length > 0 ? await FolderService.listFoldersWhere(caller, inArray(folders.id, [...scope])) : [];
    const tops = all.filter((folder) => folder.parentId === null || !scope.includes(folder.parentId));
    return {
      folder: null,
      ancestors: [],
      folders: tops.filter((f) => !f.pinned),
      videos: [],
      pinnedFolders: tops.filter((f) => f.pinned),
      pinnedVideos: [],
      nextCursor: null,
      videoCount: 0,
    };
  },

  /** Folders of the organization matching `where`, with their counts, most recently changed first. */
  async listFoldersWhere(caller: BrowseCaller, where: SQL | undefined): Promise<FolderSummaryRow[]> {
    const { orgId } = caller;
    const rows = await db
      .select({
        ...folderSummaryCols,
        // The outer table is referenced by its literal name: drizzle renders
        // ${folders.id} unqualified, which binds to the inner table instead.
        videoCount: sql<number>`(SELECT count(*)::int FROM "video" v WHERE v.folder_id = "folder"."id" AND v.org_id = ${orgId} AND v.deleted_at IS NULL AND v.replaces_video_id IS NULL${shownInFolder(caller)})`,
        subfolderCount: sql<number>`(SELECT count(*)::int FROM "folder" c WHERE c.parent_id = "folder"."id" AND c.org_id = ${orgId})`,
      })
      .from(folders)
      .where(and(eq(folders.orgId, orgId), where))
      .orderBy(desc(folders.updatedAt));
    const totals = await totalVideoCounts(
      caller,
      rows.map((row) => row.id),
    );
    return rows.map((row) => ({ ...row, totalVideoCount: totals.get(row.id) ?? 0 }));
  },

  /**
   * One page of the videos directly in a folder (the root when `parentId` is
   * null): pinned first, then the chosen sort, then id, so a keyset cursor
   * walks it without repeats. Also the number of videos the filters match.
   */
  async listChildVideos(caller: BrowseCaller, parentId: string | null, query: BrowseVideosQuery) {
    const { orgId } = caller;
    const order = SORT_ORDER[query.sort];
    const filters = and(
      eq(videos.orgId, orgId),
      isNull(videos.deletedAt),
      // A file replacement (MKT-44) is part of the video it replaces, not a video of its own.
      isNull(videos.replacesVideoId),
      shownTo(caller),
      parentId === null ? isNull(videos.folderId) : eq(videos.folderId, parentId),
      query.status === "all" ? undefined : inArray(videos.status, STATUS_GROUPS[query.status]),
      query.q ? ilike(videos.title, `%${escapeLike(query.q)}%`) : undefined,
    );
    const countRows = db
      .select({ count: sql<number>`count(*)::int` })
      .from(videos)
      .where(filters);
    if (query.limit === 0) {
      const [counted] = await countRows;
      return { videos: [], nextCursor: null, total: counted?.count ?? 0 };
    }

    const [rows, [counted]] = await Promise.all([
      db.query.videos.findMany({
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
          uploaderId: true,
          errorReason: true,
          requeueCount: true,
          transcodeInfo: true,
        },
        where: and(filters, query.cursor ? afterCursor(query.cursor) : undefined),
        orderBy: [
          desc(videos.pinned),
          order.ascending ? asc(order.key) : desc(order.key),
          order.ascending ? asc(videos.id) : desc(videos.id),
        ],
        // One extra row tells whether another page follows.
        limit: query.limit + 1,
        extras: { sortValue: sql<string>`(${order.key})::text`.as("sort_value") },
        with: { assets: { columns: { type: true, storageKey: true } } },
      }),
      countRows,
    ]);

    const pageRows = rows.slice(0, query.limit);
    const last = pageRows.at(-1);
    const nextCursor =
      rows.length > query.limit && last
        ? encodeBrowseCursor({ sort: query.sort, pinned: last.pinned, value: last.sortValue, id: last.id })
        : null;

    const page = await Promise.all(
      pageRows.map(async ({ assets: refs, sortValue: _sortValue, ...row }) => {
        const { uploaderId, errorReason, requeueCount: _requeueCount, transcodeInfo: _transcodeInfo, ...video } = row;
        const assetMap = new Map(refs.map((a) => [a.type, a]));
        const [thumbnailUrl, previewUrl, { progress }] = await Promise.all([
          stillUrl(video, assetMap.get("thumbnail"), "thumbnail"),
          stillUrl(video, assetMap.get("preview_gif"), "preview_gif"),
          VideoService.presentTranscode(row),
        ]);
        const playbackUrl = assetMap.has("hls_playlist") ? masterPlaylistUrl(video.playbackId) : null;
        const failure = { status: video.status, errorReason };
        return {
          ...video,
          thumbnailUrl,
          previewUrl,
          playbackUrl,
          failureReason: toFailureReason(failure),
          failureCode: toFailureCode(failure),
          progress,
          canEdit: canEditVideo(caller, { uploaderId }),
        };
      }),
    );
    return { videos: page, nextCursor, total: counted?.count ?? 0 };
  },

  /**
   * A folder's contents: every child folder, and one page of its videos
   * (see `listChildVideos`), split into pinned and the rest.
   */
  async browse(caller: BrowseCaller, parentId: string | null, query: BrowseVideosQuery) {
    const { orgId } = caller;
    const [folder, ancestors, children, childVideos] = await Promise.all([
      parentId ? FolderService.getByIdIfOwner(parentId, orgId) : Promise.resolve(null),
      FolderService.getAncestors(parentId, orgId),
      // Later pages carry videos only: the folders came with the first.
      query.cursor ? Promise.resolve([]) : FolderService.listChildFolders(caller, parentId),
      FolderService.listChildVideos(caller, parentId, query),
    ]);

    return {
      folder: folder ? presentFolder(folder) : null,
      ancestors,
      folders: children.filter((f) => !f.pinned),
      videos: childVideos.videos.filter((v) => !v.pinned),
      pinnedFolders: children.filter((f) => f.pinned),
      pinnedVideos: childVideos.videos.filter((v) => v.pinned),
      nextCursor: childVideos.nextCursor,
      videoCount: childVideos.total,
    };
  },

  async create(
    orgId: string,
    userId: string | null,
    input: {
      name: string;
      parentId?: string | null;
      visibility?: "private" | "public";
      color?: string;
      coverImageUrl?: string | null;
      description?: string | null;
      pinned?: boolean;
      defaultVideoPrivate?: boolean;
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
        // Left out, these take the column defaults: private, slate, unpinned, new videos private.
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
    // Nothing to change (the route refuses an empty body; this keeps other callers off Drizzle's "No values to set").
    if (Object.values(patch).every((value: unknown) => value === undefined)) {
      const current = await FolderService.getByIdIfOwner(folderId, orgId);
      return current ? { ok: true, folder: current } : null;
    }
    const { parentId } = patch;
    if (parentId === folderId) return { ok: false, error: "Folder cannot be its own parent" };
    return db.transaction(async (tx): Promise<FolderResult | null> => {
      if (parentId) {
        await lockFolderTree(tx, orgId);
        const descendants = await getDescendantIds(tx, folderId, orgId);
        if (descendants.includes(parentId)) {
          return { ok: false, error: "Cannot move folder into its own descendant" };
        }
        const parent = await tx.query.folders.findFirst({
          columns: { id: true },
          where: and(eq(folders.id, parentId), eq(folders.orgId, orgId)),
        });
        if (!parent) return { ok: false, error: "Parent folder not found" };
      }
      const [updated] = await tx
        .update(folders)
        .set(patch)
        .where(and(eq(folders.id, folderId), eq(folders.orgId, orgId)))
        .returning();
      return updated ? { ok: true, folder: updated } : null;
    });
  },

  /**
   * Delete a folder. One that holds folders or videos (outside the trash) is
   * refused unless `moveContents` is set; then its folders and videos,
   * trashed ones included, move up to its parent (the root for a top-level
   * folder) before it goes. Nothing below it is deleted.
   */
  async delete(folderId: string, orgId: string, options: { moveContents: boolean }): Promise<FolderDeleteResult> {
    return db.transaction(async (tx): Promise<FolderDeleteResult> => {
      await lockFolderTree(tx, orgId);
      const folder = await tx.query.folders.findFirst({
        columns: { id: true, parentId: true },
        where: and(eq(folders.id, folderId), eq(folders.orgId, orgId)),
      });
      if (!folder) return { ok: false, reason: "not_found" };

      const [subfolders] = await tx
        .select({ n: count() })
        .from(folders)
        .where(and(eq(folders.orgId, orgId), eq(folders.parentId, folderId)));
      const [liveVideos] = await tx
        .select({ n: count() })
        .from(videos)
        .where(and(eq(videos.orgId, orgId), eq(videos.folderId, folderId), isNull(videos.deletedAt)));
      const folderCount = subfolders?.n ?? 0;
      const videoCount = liveVideos?.n ?? 0;
      if ((folderCount > 0 || videoCount > 0) && !options.moveContents) {
        return { ok: false, reason: "not_empty", folders: folderCount, videos: videoCount };
      }

      const movedFolders = await tx
        .update(folders)
        .set({ parentId: folder.parentId })
        .where(and(eq(folders.orgId, orgId), eq(folders.parentId, folderId)))
        .returning({ id: folders.id });
      const movedVideos = await tx
        .update(videos)
        .set({ folderId: folder.parentId })
        .where(and(eq(videos.orgId, orgId), eq(videos.folderId, folderId)))
        .returning({ id: videos.id, deletedAt: videos.deletedAt });
      await tx.delete(folders).where(and(eq(folders.id, folderId), eq(folders.orgId, orgId)));
      return {
        ok: true,
        movedTo: folder.parentId,
        movedFolders: movedFolders.length,
        movedVideos: movedVideos.filter((video) => video.deletedAt === null).length,
        movedVideoIds: movedVideos.map((video) => video.id),
      };
    });
  },
};
