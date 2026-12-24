import type { Principal } from "@server/auth/principal";
import { canEditVideo } from "@server/auth/principal";
import { stillUrl } from "@server/modules/v1/videos/presenter";

import { and, asc, count, desc, eq, gt, gte, inArray, isNull, lt, lte, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { organization } from "@vidcastx/database/schema/auth-schema";
import { playlistItems, playlists } from "@vidcastx/database/schema/playlist-schema";
import { assets, videos } from "@vidcastx/database/schema/video-schema";

import type { Onlooker } from "../videos/folder-filter";
import { posterUrl } from "../playback/urls";
import { isShownTo, shownTo } from "../videos/folder-filter";
import { organizationBranding } from "../viewer-access/settings";
import { MAX_PLAYLIST_VIDEOS } from "./model";

type Playlist = typeof playlists.$inferSelect;
type Visibility = Playlist["visibility"];

/** Whose view of a playlist it is: they neither see nor add videos the library does not show them. */
type Scope = Onlooker;

export type PlaylistResult<T> = { ok: true; value: T } | { ok: false; code: 400 | 404; error: string };

/** Playlists one organization lists at most (newest first). */
const MAX_LISTED = 500;

/** Who may change a playlist: owners, admins and API keys any, a member only the ones they made. */
export function canEditPlaylist(principal: Pick<Principal, "role" | "userId">, playlist: Pick<Playlist, "createdBy">) {
  return canEditVideo(principal, { uploaderId: playlist.createdBy });
}

export const EDIT_PLAYLIST_FORBIDDEN =
  "Members can change only the playlists they made; this needs an owner or admin role";

function present(playlist: Playlist, videoCount: number) {
  return {
    id: playlist.id,
    title: playlist.title,
    description: playlist.description,
    visibility: playlist.visibility,
    playbackId: playlist.playbackId,
    createdBy: playlist.createdBy,
    createdAt: playlist.createdAt,
    updatedAt: playlist.updatedAt,
    videoCount,
  };
}

/** Why `publicPlaylist` leaves a video out, or null. */
function skippedBecause(
  video: Pick<typeof videos.$inferSelect, "deletedAt" | "takenDownAt" | "status" | "visibility">,
): "trashed" | "taken_down" | "not_ready" | "private" | null {
  if (video.deletedAt !== null) return "trashed";
  if (video.takenDownAt !== null) return "taken_down";
  if (video.status !== "ready") return "not_ready";
  return video.visibility === "public" ? null : "private";
}

/** The same IDs once each, or the first duplicate. */
function duplicateOf(videoIds: readonly string[]): string | null {
  const seen = new Set<string>();
  for (const id of videoIds) {
    if (seen.has(id)) return id;
    seen.add(id);
  }
  return null;
}

/** Of `videoIds`, the ones that are not videos of the organization outside the trash the caller may see. */
async function unknownVideos(orgId: string, videoIds: readonly string[], scope: Scope): Promise<string[]> {
  if (videoIds.length === 0) return [];
  const rows = await db
    .select({ id: videos.id })
    .from(videos)
    .where(and(eq(videos.orgId, orgId), inArray(videos.id, [...videoIds]), isNull(videos.deletedAt), shownTo(scope)));
  const known = new Set(rows.map((row) => row.id));
  return videoIds.filter((id) => !known.has(id));
}

async function checkVideoIds(orgId: string, videoIds: readonly string[], scope: Scope): Promise<string | null> {
  const duplicate = duplicateOf(videoIds);
  if (duplicate) return `Video ${duplicate} is listed twice`;
  const [unknown] = await unknownVideos(orgId, videoIds, scope);
  return unknown ? `Video ${unknown} not found` : null;
}

const PLAYLIST_FULL = {
  ok: false,
  code: 400,
  error: `A playlist holds at most ${String(MAX_PLAYLIST_VIDEOS)} videos`,
} as const;

type Executor = Pick<typeof db, "select">;
type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Runs `change` while nothing else changes the playlist's positions. Every write that touches them
 * goes through here: two at once would each shift positions the other had read.
 */
async function changingPositions<T>(playlistId: string, change: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.select({ id: playlists.id }).from(playlists).where(eq(playlists.id, playlistId)).for("update");
    return change(tx);
  });
}

/** Every video of a playlist in order, and whether the caller sees it. */
async function placesOf(executor: Executor, playlistId: string, scope: Scope) {
  const rows = await executor
    .select({ videoId: videos.id, position: playlistItems.position, folderId: videos.folderId, status: videos.status })
    .from(playlistItems)
    .innerJoin(videos, eq(videos.id, playlistItems.videoId))
    .where(eq(playlistItems.playlistId, playlistId))
    .orderBy(asc(playlistItems.position));
  return rows.map(({ folderId, status, ...row }) => ({ ...row, seen: isShownTo(scope, { folderId, status }) }));
}

/** The place `position` names in the whole playlist: the caller counts only the videos they see. */
async function wholePosition(executor: Executor, playlistId: string, position: number, scope: Scope): Promise<number> {
  if (scope.folderIds === null) return position;
  const places = await placesOf(executor, playlistId, scope);
  return places.filter((place) => place.seen)[position]?.position ?? places.length;
}

/** One video's row in a playlist, or undefined when the playlist does not hold it or the caller cannot see it. */
async function itemOf(executor: Executor, playlistId: string, videoId: string, scope: Scope) {
  const [item] = await executor
    .select({ id: playlistItems.id, position: playlistItems.position })
    .from(playlistItems)
    .innerJoin(videos, eq(videos.id, playlistItems.videoId))
    .where(and(eq(playlistItems.playlistId, playlistId), eq(playlistItems.videoId, videoId), shownTo(scope)));
  return item;
}

export const PlaylistService = {
  /** The organization's playlists; a video the caller is not shown counts for nothing in them. */
  async list(caller: Scope & Pick<Principal, "orgId">, videoId: string | undefined) {
    const rows = await db
      .select({
        playlist: playlists,
        // Trashed videos count: the playlist's page still lists them.
        videoCount: count(videos.id),
        duration: sql<number>`coalesce(sum(${videos.duration}) FILTER (WHERE ${videos.deletedAt} IS NULL), 0)`.mapWith(
          Number,
        ),
      })
      .from(playlists)
      .leftJoin(playlistItems, eq(playlistItems.playlistId, playlists.id))
      .leftJoin(videos, and(eq(videos.id, playlistItems.videoId), shownTo(caller)))
      .where(eq(playlists.orgId, caller.orgId))
      .groupBy(playlists.id)
      .orderBy(desc(playlists.createdAt))
      .limit(MAX_LISTED);
    const holding = videoId === undefined ? null : await playlistsHolding(videoId, caller);
    const covers = await coversOf(
      rows.map((row) => row.playlist.id),
      caller,
    );
    return rows.map((row) => ({
      ...present(row.playlist, row.videoCount),
      duration: row.duration,
      thumbnailUrl: covers.get(row.playlist.id) ?? null,
      ...(holding === null ? {} : { containsVideo: holding.has(row.playlist.id) }),
    }));
  },

  async inOrg(id: string, orgId: string): Promise<Playlist | undefined> {
    return db.query.playlists.findFirst({ where: and(eq(playlists.id, id), eq(playlists.orgId, orgId)) });
  },

  /**
   * The playlist with its videos in order (trashed ones flagged), for the dashboard. Videos the
   * caller is not shown are left out, and `position` counts the ones they see.
   */
  async detail(playlist: Playlist, scope: Scope) {
    const items = await db.query.playlistItems.findMany({
      where: eq(playlistItems.playlistId, playlist.id),
      orderBy: [asc(playlistItems.position)],
      with: {
        video: {
          columns: {
            id: true,
            title: true,
            folderId: true,
            status: true,
            visibility: true,
            duration: true,
            playbackId: true,
            playbackPolicy: true,
            deletedAt: true,
            takenDownAt: true,
          },
          with: { assets: { columns: { type: true, storageKey: true } } },
        },
      },
    });
    const seen = items.filter(({ video }) => isShownTo(scope, video));
    const presented = await Promise.all(
      seen.map(async ({ video }, position) => ({
        id: video.id,
        title: video.title,
        status: video.status,
        visibility: video.visibility,
        duration: video.duration,
        playbackId: video.playbackId,
        position,
        thumbnailUrl: await stillUrl(
          video,
          video.assets.find((asset) => asset.type === "thumbnail"),
          "thumbnail",
        ),
        trashed: video.deletedAt !== null,
        skipped: skippedBecause(video),
      })),
    );
    return { ...present(playlist, presented.length), videos: presented };
  },

  async create(
    caller: Scope & Pick<Principal, "orgId" | "userId">,
    input: { title: string; description?: string | null; visibility?: Visibility; videoIds?: string[] },
  ): Promise<PlaylistResult<Playlist>> {
    const videoIds = input.videoIds ?? [];
    const { orgId, userId } = caller;
    const refusal = await checkVideoIds(orgId, videoIds, caller);
    if (refusal) return { ok: false, code: 400, error: refusal };
    const playlist = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(playlists)
        .values({
          orgId,
          title: input.title.trim(),
          description: input.description ?? null,
          visibility: input.visibility ?? "private",
          createdBy: userId,
        })
        .returning();
      if (!row) throw new Error("playlist insert returned no row");
      if (videoIds.length > 0) {
        await tx
          .insert(playlistItems)
          .values(videoIds.map((videoId, position) => ({ playlistId: row.id, videoId, position })));
      }
      return row;
    });
    return { ok: true, value: playlist };
  },

  async update(
    playlist: Playlist,
    patch: { title?: string; description?: string | null; visibility?: Visibility },
  ): Promise<Playlist> {
    const changes = { ...patch, ...(patch.title === undefined ? {} : { title: patch.title.trim() }) };
    if (Object.keys(changes).length === 0) return playlist;
    const [row] = await db.update(playlists).set(changes).where(eq(playlists.id, playlist.id)).returning();
    return row ?? playlist;
  },

  async remove(playlist: Playlist): Promise<void> {
    await db.delete(playlists).where(eq(playlists.id, playlist.id));
  },

  /** Replaces the playlist's videos with `requested`, in that order; the ones the caller cannot see stay. */
  async setVideos(playlist: Playlist, requested: string[], scope: Scope): Promise<PlaylistResult<null>> {
    const refusal = await checkVideoIds(playlist.orgId, requested, scope);
    if (refusal) return { ok: false, code: 400, error: refusal };
    return changingPositions(playlist.id, async (tx): Promise<PlaylistResult<null>> => {
      const videoIds = [...requested];
      for (const [index, place] of (await placesOf(tx, playlist.id, scope)).entries()) {
        if (!place.seen) videoIds.splice(index, 0, place.videoId);
      }
      if (videoIds.length > MAX_PLAYLIST_VIDEOS) return PLAYLIST_FULL;
      await tx.delete(playlistItems).where(eq(playlistItems.playlistId, playlist.id));
      if (videoIds.length > 0) {
        await tx
          .insert(playlistItems)
          .values(videoIds.map((videoId, position) => ({ playlistId: playlist.id, videoId, position })));
      }
      await tx.update(playlists).set({ updatedAt: new Date() }).where(eq(playlists.id, playlist.id));
      return { ok: true, value: null };
    });
  },

  /** Adds one video at `position` (the end by default); a video already in the playlist stays where it is. */
  async addVideo(
    playlist: Playlist,
    videoId: string,
    position: number | undefined,
    scope: Scope,
  ): Promise<PlaylistResult<null>> {
    const [unknown] = await unknownVideos(playlist.orgId, [videoId], scope);
    if (unknown) return { ok: false, code: 404, error: "Video not found" };
    return changingPositions(playlist.id, async (tx): Promise<PlaylistResult<null>> => {
      const size = await tx.$count(playlistItems, eq(playlistItems.playlistId, playlist.id));
      if (size >= MAX_PLAYLIST_VIDEOS) return PLAYLIST_FULL;
      const [existing] = await tx
        .select({ position: playlistItems.position })
        .from(playlistItems)
        .where(and(eq(playlistItems.playlistId, playlist.id), eq(playlistItems.videoId, videoId)));
      if (existing) return { ok: true, value: null };
      const at = position === undefined ? size : Math.min(await wholePosition(tx, playlist.id, position, scope), size);
      await tx
        .update(playlistItems)
        .set({ position: sql`${playlistItems.position} + 1` })
        .where(and(eq(playlistItems.playlistId, playlist.id), gte(playlistItems.position, at)));
      await tx.insert(playlistItems).values({ playlistId: playlist.id, videoId, position: at });
      await tx.update(playlists).set({ updatedAt: new Date() }).where(eq(playlists.id, playlist.id));
      return { ok: true, value: null };
    });
  },

  /** Moves one video to `position` (0 is first, past the end is last). False when the playlist does not hold it. */
  async moveVideo(playlist: Playlist, videoId: string, position: number, scope: Scope): Promise<boolean> {
    return changingPositions(playlist.id, async (tx) => {
      const inPlaylist = eq(playlistItems.playlistId, playlist.id);
      const item = await itemOf(tx, playlist.id, videoId, scope);
      if (!item) return false;
      const wanted = await wholePosition(tx, playlist.id, position, scope);
      const to = Math.min(wanted, (await tx.$count(playlistItems, inPlaylist)) - 1);
      if (to === item.position) return true;
      const up = to < item.position;
      await tx
        .update(playlistItems)
        .set({ position: sql`${playlistItems.position} + ${up ? 1 : -1}::int` })
        .where(
          and(
            inPlaylist,
            up
              ? and(gte(playlistItems.position, to), lt(playlistItems.position, item.position))
              : and(gt(playlistItems.position, item.position), lte(playlistItems.position, to)),
          ),
        );
      await tx.update(playlistItems).set({ position: to }).where(eq(playlistItems.id, item.id));
      await tx.update(playlists).set({ updatedAt: new Date() }).where(eq(playlists.id, playlist.id));
      return true;
    });
  },

  async removeVideo(playlist: Playlist, videoId: string, scope: Scope): Promise<boolean> {
    return changingPositions(playlist.id, async (tx) => {
      if (!(await itemOf(tx, playlist.id, videoId, scope))) return false;
      const [removed] = await tx
        .delete(playlistItems)
        .where(and(eq(playlistItems.playlistId, playlist.id), eq(playlistItems.videoId, videoId)))
        .returning({ position: playlistItems.position });
      if (!removed) return false;
      await tx
        .update(playlistItems)
        .set({ position: sql`${playlistItems.position} - 1` })
        .where(and(eq(playlistItems.playlistId, playlist.id), gt(playlistItems.position, removed.position)));
      await tx.update(playlists).set({ updatedAt: new Date() }).where(eq(playlists.id, playlist.id));
      return true;
    });
  },

  /**
   * A public playlist of a live organization, with only its public, ready videos that are neither
   * trashed nor taken down: what its page and embed show. `null` for anything else.
   */
  async publicPlaylist(playbackId: string) {
    const [playlist] = await db
      .select({
        id: playlists.id,
        playbackId: playlists.playbackId,
        title: playlists.title,
        description: playlists.description,
        orgId: playlists.orgId,
      })
      .from(playlists)
      .innerJoin(organization, eq(organization.id, playlists.orgId))
      .where(
        and(eq(playlists.playbackId, playbackId), eq(playlists.visibility, "public"), isNull(organization.deletedAt)),
      );
    if (!playlist) return null;
    const rows = await db
      .select({
        playbackId: videos.playbackId,
        title: videos.title,
        description: videos.description,
        duration: videos.duration,
        aspectRatio: videos.aspectRatio,
        thumbnail: assets.storageKey,
      })
      .from(playlistItems)
      .innerJoin(videos, eq(videos.id, playlistItems.videoId))
      .leftJoin(assets, and(eq(assets.videoId, videos.id), eq(assets.type, "thumbnail")))
      .where(
        and(
          eq(playlistItems.playlistId, playlist.id),
          eq(videos.status, "ready"),
          eq(videos.visibility, "public"),
          isNull(videos.deletedAt),
          isNull(videos.takenDownAt),
        ),
      )
      .orderBy(asc(playlistItems.position));
    return {
      playbackId: playlist.playbackId,
      title: playlist.title,
      description: playlist.description,
      videos: rows.map((row) => ({
        playbackId: row.playbackId,
        title: row.title,
        description: row.description,
        duration: row.duration,
        aspectRatio: row.aspectRatio,
        posterUrl: row.thumbnail === null ? null : posterUrl(row.playbackId),
      })),
      branding: await organizationBranding(playlist.orgId),
    };
  },
};

/** The poster of each playlist's first video the caller sees that has one. */
async function coversOf(playlistIds: string[], scope: Scope): Promise<Map<string, string | null>> {
  if (playlistIds.length === 0) return new Map();
  const rows = await db
    .selectDistinctOn([playlistItems.playlistId], {
      playlistId: playlistItems.playlistId,
      playbackId: videos.playbackId,
      playbackPolicy: videos.playbackPolicy,
      storageKey: assets.storageKey,
    })
    .from(playlistItems)
    .innerJoin(videos, and(eq(videos.id, playlistItems.videoId), isNull(videos.deletedAt)))
    .innerJoin(assets, and(eq(assets.videoId, videos.id), eq(assets.type, "thumbnail")))
    .where(and(inArray(playlistItems.playlistId, playlistIds), shownTo(scope)))
    .orderBy(playlistItems.playlistId, asc(playlistItems.position));
  const urls = await Promise.all(rows.map(async (row) => stillUrl(row, row, "thumbnail")));
  return new Map(rows.map((row, index) => [row.playlistId, urls[index] ?? null]));
}

/** IDs of the playlists that hold `videoId`; none for a video the caller cannot see. */
async function playlistsHolding(videoId: string, scope: Scope): Promise<Set<string>> {
  const rows = await db
    .select({ playlistId: playlistItems.playlistId })
    .from(playlistItems)
    .innerJoin(videos, eq(videos.id, playlistItems.videoId))
    .where(and(eq(playlistItems.videoId, videoId), shownTo(scope)));
  return new Set(rows.map((row) => row.playlistId));
}
