import type { Principal } from "@server/auth/principal";
import type { ProcessingAssetKeys } from "@server/modules/internal/asset-keys";
import type { SQL } from "@vidcastx/database";
import type { EncodingPreset, Mp4Support, TranscodeInfo } from "@vidcastx/database/schema/video-schema";
import { likePattern } from "@server/ai/search";
import { inFolderScope, OUTSIDE_FOLDER_SCOPE } from "@server/auth/folder-scope";
import { features } from "@server/lib/features";
import { objectStorage } from "@server/lib/object-storage";
import { misplacedAssetKey } from "@server/modules/internal/asset-keys";
import { invalidatePlayable } from "@server/modules/v1/playback/cache";
import { notifyVideoOutcome } from "@server/notifications/notify";
import { refuseOverStorageQuota } from "@server/usage/quota";
import { tryCatch } from "@server/utils/try-catch";
import { enqueueDeliveries } from "@server/webhooks/emit";

import {
  and,
  arrayContains,
  desc,
  eq,
  gt,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  not,
  or,
  sql,
} from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { folders } from "@vidcastx/database/schema/folder-schema";
import { liveSessions } from "@vidcastx/database/schema/live-stream-schema";
import { assets, videos } from "@vidcastx/database/schema/video-schema";
import { generateId } from "@vidcastx/database/utils/id";
import { videoFileExtension } from "@vidcastx/media-formats";
import { cancelPendingTranscodeJob, removeFinishedTranscodeJobs, transcodeLog, transcodeState } from "@vidcastx/queue";

import type { ReplacedMedia } from "../media/replace";
import type { MediaReport } from "../media/reports";
import type { OrgDefaults } from "../organization-settings/service";
import type { CaptionStatus } from "./accessibility";
import type { ListCursor } from "./list-cursor";
import { deleteReplacedMedia, swapReplacement } from "../media/replace";
import { misplacedMediaKey, recordTranscodeMedia } from "../media/reports";
import { resolveOrgLimits } from "../organization-limits/service";
import { resolveOrgDefaults } from "../organization-settings/service";
import { accessibilityCompleteSql, captionStatusSql } from "./accessibility-sql";
import { aspectRatioOf } from "./aspect-ratio";
import { callerFields } from "./caller-fields";
import { failVideo, stageStaticRenditionsReady, stageVideoEvent } from "./events";
import type { Onlooker } from "./folder-filter";
import { shownTo } from "./folder-filter";
import { checkMetadata, normalizeTags } from "./labels";
import { encodeListCursor } from "./list-cursor";
import { PRESENTED_RELATIONS, presentVideo, UPLOAD_ABORTED_REASON } from "./presenter";
import { SOURCE_DELETED_MESSAGE } from "./source-retention";
import { fileTooLarge } from "./upload-limits";

/** Delete stored files nothing points at any more. Best effort: a leftover costs storage, never playback. */
async function deleteFiles(videoId: string, keys: string[]): Promise<void> {
  const results = await Promise.allSettled(keys.map(async (key) => objectStorage().deleteObject(key)));
  const failed = results.filter((result) => result.status === "rejected");
  if (failed.length > 0) console.error(`[VideoService] Could not delete old files of ${videoId}`, failed[0]?.reason);
}

/**
 * Inside the ready report's transaction: write the media report, swap a
 * replacement onto the video it replaces (MKT-44), and stage `video.ready`
 * (and `video.static_renditions.ready` when downloads are ready) for the
 * video viewers know.
 */
async function recordReady(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  videoId: string,
  existing: { playbackId: string; replacesVideoId: string | null },
  data: { media?: MediaReport } | undefined,
) {
  const { readyDownloads, orphanKeys } = await recordTranscodeMedia(tx, videoId, data?.media ?? {});
  let readyVideoId = videoId;
  let playbackId = existing.playbackId;
  let replaced: ReplacedMedia | null = null;
  if (existing.replacesVideoId) {
    replaced = await swapReplacement(tx, videoId);
    if (replaced) {
      readyVideoId = existing.replacesVideoId;
      const [original] = await tx
        .select({ playbackId: videos.playbackId })
        .from(videos)
        .where(eq(videos.id, readyVideoId));
      playbackId = original?.playbackId ?? playbackId;
    }
  }
  const deliveryIds = await stageVideoEvent(tx, "video.ready", readyVideoId);
  if (readyDownloads > 0) deliveryIds.push(...(await stageStaticRenditionsReady(tx, readyVideoId)));
  return { readyVideoId, playbackId, deliveryIds, replaced, orphanKeys };
}

type Video = typeof videos.$inferSelect;

/**
 * `publishedAt` for a visibility change: set when a private video becomes public (and kept while it
 * stays public), cleared when it turns private. Segment URLs carry it (see `segmentVersion`), so a
 * video made public again never reuses segment URLs a CDN cached before it went private. Making a
 * video public also drops its schedule. `published` says whether the video just went public.
 */
async function publishedAtChange(videoId: string, visibility: "private" | "public" | undefined) {
  if (visibility === undefined) return { columns: {}, published: false };
  if (visibility === "private") return { columns: { publishedAt: null }, published: false };
  const [current] = await db
    .select({ visibility: videos.visibility, publishedAt: videos.publishedAt })
    .from(videos)
    .where(eq(videos.id, videoId));
  if (current?.visibility === "public" && current.publishedAt) return { columns: {}, published: false };
  return {
    columns: { publishedAt: new Date(), scheduledAt: null },
    published: current?.visibility !== "public",
  };
}

export interface ListVideosOptions {
  page: number;
  limit: number;
  trashed: boolean;
  cursor?: ListCursor;
  status?: Video["status"];
  folderId?: string;
  externalId?: string;
  /** Matches titles, IDs, external IDs and tags. */
  q?: string;
  /** Matches titles only. */
  title?: string;
  /** `live`: recordings of live streams; `on-demand`: everything else. */
  type?: "on-demand" | "live";
  createdAfter?: Date;
  createdBefore?: Date;
  /** Only videos carrying every one of these (normalized) tags. */
  tags?: string[];
  /** Only videos whose metadata holds every one of these pairs. */
  metadata?: Record<string, string>;
  captions?: CaptionStatus;
  accessibility?: "complete" | "incomplete";
  audioDescription?: NonNullable<Video["audioDescription"]> | "not_stated";
  review?: NonNullable<Video["reviewStatus"]>;
  /** Only videos scheduled to be published. */
  scheduled?: boolean;
  /** True: only taken-down videos; false: none of them. */
  takenDown?: boolean;
}

/** Titles, external IDs and tags containing the text, or the video with that ID. */
function textFilter(query: string): SQL | undefined {
  const pattern = likePattern(query);
  return or(
    ilike(videos.title, pattern),
    ilike(videos.externalId, pattern),
    eq(videos.id, query),
    sql`EXISTS (SELECT 1 FROM unnest(${videos.tags}) AS tag WHERE tag ILIKE ${pattern})`,
  );
}

/** `videos` stays out of the subquery: the relational list query renames the table, and only outside of subqueries. */
function isLiveRecording(): SQL {
  return inArray(
    videos.id,
    db.select({ id: liveSessions.recordingVideoId }).from(liveSessions).where(isNotNull(liveSessions.recordingVideoId)),
  );
}

/** The library filters beyond status, folder and dates. */
function labelFilters(query: ListVideosOptions): (SQL | undefined)[] {
  return [
    query.q ? textFilter(query.q) : undefined,
    query.title ? ilike(videos.title, likePattern(query.title)) : undefined,
    query.type === "live" ? isLiveRecording() : undefined,
    query.type === "on-demand" ? not(isLiveRecording()) : undefined,
    query.tags && query.tags.length > 0 ? arrayContains(videos.tags, query.tags) : undefined,
    query.metadata && Object.keys(query.metadata).length > 0
      ? sql`${videos.metadata} @> ${JSON.stringify(query.metadata)}::jsonb`
      : undefined,
    query.captions ? sql`${captionStatusSql()} = ${query.captions}` : undefined,
    query.accessibility === "complete" ? accessibilityCompleteSql() : undefined,
    query.accessibility === "incomplete" ? sql`NOT ${accessibilityCompleteSql()}` : undefined,
    query.audioDescription === "not_stated" ? isNull(videos.audioDescription) : undefined,
    query.audioDescription && query.audioDescription !== "not_stated"
      ? eq(videos.audioDescription, query.audioDescription)
      : undefined,
    query.review ? eq(videos.reviewStatus, query.review) : undefined,
    query.scheduled ? isNotNull(videos.scheduledAt) : undefined,
    query.takenDown === true ? isNotNull(videos.takenDownAt) : undefined,
    query.takenDown === false ? isNull(videos.takenDownAt) : undefined,
  ];
}

/** The settings a new draft video can be created with. */
export interface DraftSettings {
  title?: string;
  description?: string;
  folderId?: string | null;
  visibility?: "private" | "public";
  externalId?: string | null;
  passthrough?: string | null;
  /** False: no AI for this video. Null or absent: the organization's default. */
  aiEnabled?: boolean | null;
  aiLanguage?: string | null;
  tags?: string[];
  metadata?: Record<string, string>;
}

type Labels = { ok: true; tags?: string[]; metadata?: Record<string, string> } | { ok: false; error: string };

/** Normalize and check the tags and metadata of a create or update; absent ones stay absent. */
export function checkLabels(input: {
  tags?: string[] | undefined;
  metadata?: Record<string, string> | undefined;
}): Labels {
  const result: Labels = { ok: true };
  if (input.tags !== undefined) {
    const tags = normalizeTags(input.tags);
    if (!tags.ok) return tags;
    result.tags = tags.value;
  }
  if (input.metadata !== undefined) {
    const metadata = checkMetadata(input.metadata);
    if (!metadata.ok) return metadata;
    result.metadata = metadata.value;
  }
  return result;
}

/**
 * Trashing cancels a transcode: a dispatched or processing video goes back to
 * `queued` in a new dispatch round, so its waiting job is dropped, a running
 * worker's reports are refused (it stops at its next report) and the
 * dispatcher skips it while it is in the trash. Restored, it transcodes again.
 */
async function stopTranscodeOfTrashed(videoId: string): Promise<void> {
  const [stopped] = await db
    .update(videos)
    .set({ status: "queued", requeueCount: sql`${videos.requeueCount} + 1` })
    .where(and(eq(videos.id, videoId), inArray(videos.status, ["dispatched", "processing"])))
    .returning({ requeueCount: videos.requeueCount });
  if (!stopped) return;
  await cancelPendingTranscodeJob(videoId, stopped.requeueCount - 1);
  console.warn(`[VideoService] Stopped the transcode of trashed video ${videoId}`);
}

/** Title of a draft created without a title or a file name. */
const UNTITLED_VIDEO = "Untitled video";

/** Where every file of a video's storyboard lives (the transcoder writes nothing else there). */
export function storyboardPrefix(orgId: string, videoId: string): string {
  return `storyboards/${orgId}/${videoId}/`;
}

/** States in which a transcoder is entitled to report on a video. */
const WORKER_ACTIVE_STATUSES = new Set<Video["status"]>(["dispatched", "processing"]);

function notDraft() {
  return { ok: false as const, code: 409 as const, error: "Upload already completed or video not in draft" };
}

async function folderBelongsToOrg(folderId: string, orgId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: folders.id })
    .from(folders)
    .where(and(eq(folders.id, folderId), eq(folders.orgId, orgId)))
    .limit(1);
  return Boolean(row);
}

/**
 * A new video's settings with its visibility decided: as asked, else the folder's default
 * (`defaultVideoPrivate`), else private. Null when the folder is not one of the organization's.
 */
async function withFolderDefaults(orgId: string, settings: DraftSettings): Promise<DraftSettings | null> {
  if (!settings.folderId) return settings;
  const [folder] = await db
    .select({ defaultVideoPrivate: folders.defaultVideoPrivate })
    .from(folders)
    .where(and(eq(folders.id, settings.folderId), eq(folders.orgId, orgId)))
    .limit(1);
  if (!folder) return null;
  return { ...settings, visibility: settings.visibility ?? (folder.defaultVideoPrivate ? "private" : "public") };
}

/** What a new video's file comes from: an upload named `filename`, or a URL the API fetches. */
interface DraftSource {
  filename?: string;
  input?: { url: string };
}

type ResolvedSource = { ok: true; extension: string; defaultTitle: string } | { ok: false; error: string };

/** Extension used for a URL source whose path names no known container (FFmpeg probes the file anyway). */
const DEFAULT_URL_EXTENSION = "mp4";

/** The last path segment of a URL, decoded when it can be. */
function lastPathSegment(url: URL): string {
  const segment = url.pathname.split("/").findLast((part) => part.length > 0) ?? "";
  try {
    return decodeURIComponent(segment);
  } catch (error) {
    if (error instanceof URIError) return segment;
    throw error;
  }
}

/**
 * Check a URL source's shape: http(s) and no credentials. Its address is
 * checked later, by the ingest worker, before every request.
 */
function resolveUrlSource(raw: string): ResolvedSource {
  if (!URL.canParse(raw)) return { ok: false, error: "input.url is not a valid URL" };
  const url = new URL(raw);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { ok: false, error: "input.url must use http or https" };
  }
  if (url.username || url.password) return { ok: false, error: "input.url must not contain credentials" };
  const segment = lastPathSegment(url);
  return {
    ok: true,
    extension: videoFileExtension(segment) ?? DEFAULT_URL_EXTENSION,
    defaultTitle: (segment || url.hostname).slice(0, 200),
  };
}

function resolveSource(source: DraftSource): ResolvedSource {
  if (source.input && source.filename) return { ok: false, error: "Send either filename or input, not both" };
  if (source.input) return resolveUrlSource(source.input.url);
  if (!source.filename) return { ok: false, error: "Send filename to upload a file, or input.url to fetch one" };
  const extension = videoFileExtension(source.filename);
  if (!extension) return { ok: false, error: "Unsupported file type" };
  return { ok: true, extension, defaultTitle: source.filename };
}

/** Drop the cached playback lookup of every changed video (see `playback/cache.ts`). */
async function invalidateAll(changed: { playbackId: string }[]): Promise<void> {
  await Promise.all(changed.map(async ({ playbackId }) => invalidatePlayable(playbackId)));
}

/** A retry the video's state does not allow. */
function refuseRetry(error: string) {
  return { ok: false as const, code: 409 as const, error };
}

export const VideoService = {
  /**
   * Create a draft video and its raw storage key, for an upload (`filename`)
   * or a fetch (`input.url`). Fails when the file type is not an allowed
   * video container, the URL is not http(s), or the folder is not in the
   * caller's organization.
   */
  async createDraft(
    userId: string | null,
    orgId: string,
    data: DraftSettings & DraftSource,
    folderScope: readonly string[] | null = null,
  ) {
    if (data.input && !features.urlIngest) {
      return { ok: false as const, error: "Upload from a URL is turned off on this server" };
    }
    const source = resolveSource(data);
    if (!source.ok) return { ok: false as const, error: source.error };
    const labels = checkLabels(data);
    if (!labels.ok) return { ok: false as const, error: labels.error };
    const found = await withFolderDefaults(orgId, data);
    if (!found) return { ok: false as const, error: "Folder not found" };
    const settings = { ...found, tags: labels.tags, metadata: labels.metadata };

    const values = VideoService.draftValues(
      userId,
      orgId,
      { ...settings, title: data.title ?? source.defaultTitle },
      source.extension,
      (await resolveOrgDefaults(orgId)).video,
    );
    // Someone limited to some folders adds videos only there, never at the root (MKT-16).
    if (!inFolderScope(folderScope, values.folderId)) return { ok: false as const, error: OUTSIDE_FOLDER_SCOPE };
    const [video] = await db.insert(videos).values(values).returning();
    if (!video) throw new Error(`Insert of video ${values.id} returned no row`);

    return { ok: true as const, video: await presentVideo(video) };
  },

  /**
   * The row of a new draft. Its raw key ends in `extension` when the file
   * name is known (direct uploads create the draft before it is). What the
   * request leaves out comes from the organization's `defaults`; an explicit
   * `folderId: null` keeps the video at the root.
   */
  draftValues(
    userId: string | null,
    orgId: string,
    data: DraftSettings,
    extension: string | null,
    defaults: OrgDefaults["video"],
  ) {
    const id = generateId("vid");
    const visibility = data.visibility ?? defaults.visibility;
    return {
      id,
      orgId,
      uploaderId: userId,
      title: data.title ?? UNTITLED_VIDEO,
      description: data.description ?? null,
      visibility,
      publishedAt: visibility === "public" ? new Date() : null,
      status: "draft",
      masterAccessUrl: extension ? `raw/${orgId}/${id}.${extension}` : `raw/${orgId}/${id}`,
      folderId: data.folderId === undefined ? defaults.folderId : data.folderId,
      externalId: data.externalId ?? null,
      passthrough: data.passthrough ?? null,
      aiEnabled: data.aiEnabled ?? null,
      aiLanguage: data.aiLanguage ?? null,
      tags: data.tags ?? [],
      metadata: data.metadata ?? {},
    } satisfies typeof videos.$inferInsert;
  },

  /** Whether `folderId` is a folder of `orgId`. */
  folderBelongsToOrg,

  withFolderDefaults,

  /**
   * List an organization's videos, newest first (the trash: most recently
   * trashed first), with optional filters. Pages either by `page` (offset)
   * or by `cursor` (keyset on the sort time and id); `nextCursor` is set
   * whenever more rows follow, whichever was used.
   */
  async listByOrg(principal: Pick<Principal, "orgId" | "role" | "userId" | "folderIds">, query: ListVideosOptions) {
    const { orgId } = principal;
    const sortColumn = query.trashed ? videos.deletedAt : videos.createdAt;
    const filters = and(
      eq(videos.orgId, orgId),
      query.trashed ? isNotNull(videos.deletedAt) : isNull(videos.deletedAt),
      // A file replacement (MKT-44) is part of the video it replaces, not a video of its own.
      isNull(videos.replacesVideoId),
      query.status ? eq(videos.status, query.status) : undefined,
      query.folderId ? eq(videos.folderId, query.folderId) : undefined,
      shownTo(principal),
      query.externalId ? eq(videos.externalId, query.externalId) : undefined,
      query.createdAfter ? gt(videos.createdAt, query.createdAfter) : undefined,
      query.createdBefore ? lt(videos.createdAt, query.createdBefore) : undefined,
      ...labelFilters(query),
    );
    const afterCursor = query.cursor
      ? sql`(${sortColumn}, ${videos.id}) < (${query.cursor.at}::timestamp, ${query.cursor.id})`
      : undefined;

    const [rows, totalRow] = await Promise.all([
      db.query.videos.findMany({
        where: and(filters, afterCursor),
        orderBy: [desc(sortColumn), desc(videos.id)],
        // One extra row tells whether another page follows.
        limit: query.limit + 1,
        offset: query.cursor ? 0 : (query.page - 1) * query.limit,
        extras: { cursorAt: sql<string>`${sortColumn}::text`.as("cursor_at") },
        with: PRESENTED_RELATIONS,
      }),
      db
        .select({
          count: sql<number>`count(*)::int`,
          storedBytes: sql<number>`coalesce(sum(${videos.storedBytes}), 0)`.mapWith(Number),
        })
        .from(videos)
        .where(filters),
    ]);

    const pageRows = rows.slice(0, query.limit);
    const last = pageRows.at(-1);
    const nextCursor = rows.length > query.limit && last ? encodeListCursor({ at: last.cursorAt, id: last.id }) : null;

    const forCaller = await callerFields(principal, pageRows);
    const hydrated = await Promise.all(
      pageRows.map(async ({ assets: refs, cursorAt: _cursorAt, ...video }) => ({
        ...(await presentVideo(video, refs)),
        ...forCaller(video),
        ...(await VideoService.presentTranscode(video)),
      })),
    );

    return {
      videos: hydrated,
      total: totalRow[0]?.count ?? 0,
      storedBytes: totalRow[0]?.storedBytes ?? 0,
      nextCursor,
    };
  },

  /**
   * The organization's tags outside the trash, most used first (at most 500), counting the
   * videos the caller is shown.
   */
  async tagCounts(caller: Onlooker & Pick<Principal, "orgId">): Promise<{ tag: string; count: number }[]> {
    const result = await db.execute<{ tag: string; count: number }>(sql`
      SELECT tag, count(*)::int AS count
      FROM ${videos}, unnest(${videos.tags}) AS tag
      WHERE ${and(eq(videos.orgId, caller.orgId), isNull(videos.deletedAt), isNull(videos.replacesVideoId), shownTo(caller))}
      GROUP BY tag
      ORDER BY count DESC, tag ASC
      LIMIT 500`);
    return result.rows;
  },

  /**
   * Soft delete: the video leaves the library but stays restorable.
   * Returns false when it was already in the trash.
   */
  async moveToTrash(videoId: string, orgId: string): Promise<boolean> {
    const moved = await db
      .update(videos)
      .set({ deletedAt: new Date() })
      .where(and(eq(videos.id, videoId), eq(videos.orgId, orgId), isNull(videos.deletedAt)))
      .returning({ playbackId: videos.playbackId });
    await invalidateAll(moved);
    if (moved.length > 0) await stopTranscodeOfTrashed(videoId);
    return moved.length > 0;
  },

  /** Take a video out of the trash. Returns whether it was in the trash. */
  async restoreFromTrash(videoId: string, orgId: string): Promise<boolean> {
    const restored = await db
      .update(videos)
      .set({ deletedAt: null })
      .where(and(eq(videos.id, videoId), eq(videos.orgId, orgId), isNotNull(videos.deletedAt)))
      .returning({ playbackId: videos.playbackId });
    await invalidateAll(restored);
    return restored.length > 0;
  },

  /**
   * Record the thumbnail, preview, playlist, speech track and storyboard produced by the transcoder.
   * Idempotent: a retried job overwrites the key instead of adding a row.
   */
  async addProcessingAssets(videoId: string, items: ProcessingAssetKeys, executor: Pick<typeof db, "insert"> = db) {
    const rows: (typeof assets.$inferInsert)[] = [];
    if (items.thumbnailKey) {
      rows.push({ videoId, type: "thumbnail", storageKey: items.thumbnailKey });
    }
    if (items.previewKey) {
      rows.push({ videoId, type: "preview_gif", storageKey: items.previewKey });
    }
    if (items.playbackKey) {
      rows.push({ videoId, type: "hls_playlist", storageKey: items.playbackKey });
    }
    if (items.audioKey) {
      rows.push({ videoId, type: "audio", storageKey: items.audioKey });
    }
    if (items.storyboardKey) {
      rows.push({ videoId, type: "storyboard", storageKey: items.storyboardKey });
    }
    if (rows.length === 0) return;
    await executor
      .insert(assets)
      .values(rows)
      .onConflictDoUpdate({
        target: [assets.videoId, assets.type],
        set: { storageKey: sql`excluded.storage_key`, updatedAt: new Date() },
      });
  },

  /**
   * Update editable metadata on a video. A target folder must belong to
   * the same organization.
   */
  async updateMetadata(
    videoId: string,
    orgId: string,
    patch: Partial<{
      title: string;
      description: string | null;
      visibility: "private" | "public";
      scheduledAt: Date | null;
      folderId: string | null;
      pinned: boolean;
      externalId: string | null;
      passthrough: string | null;
      aiEnabled: boolean | null;
      aiLanguage: string | null;
      keepSource: boolean;
      mp4Support: Mp4Support | null;
      maxResolution: number | null;
      encodingPreset: EncodingPreset | null;
      posterTime: number | null;
      tags: string[];
      metadata: Record<string, string>;
      audioDescription: Video["audioDescription"];
    }>,
  ) {
    if (patch.folderId && !(await folderBelongsToOrg(patch.folderId, orgId))) {
      return { ok: false as const, error: "Folder not found" };
    }
    const labels = checkLabels(patch);
    if (!labels.ok) return { ok: false as const, error: labels.error };
    const changes = { ...patch, tags: labels.tags, metadata: labels.metadata };
    // Nothing to change (the route refuses an empty body; this keeps other callers off Drizzle's "No values to set").
    if (Object.values(changes).every((value: unknown) => value === undefined)) {
      return { ok: true as const, published: false };
    }
    const visibility = await publishedAtChange(videoId, patch.visibility);
    const updated = await db
      .update(videos)
      .set({ ...changes, ...visibility.columns })
      .where(and(eq(videos.id, videoId), eq(videos.orgId, orgId)))
      .returning({ playbackId: videos.playbackId });
    // Title, description and visibility show on the watch page; visibility decides who may play.
    await invalidateAll(updated);
    return { ok: true as const, published: visibility.published && updated.length > 0 };
  },

  /**
   * Helper: Ensure user owns video
   * Used in the .derive() middleware to secure routes
   */
  async getVideoIfOwner(videoId: string, orgId: string) {
    const video = await db.query.videos.findFirst({
      where: and(eq(videos.id, videoId), eq(videos.orgId, orgId)),
      with: PRESENTED_RELATIONS,
    });
    return video ?? null;
  },

  /**
   * A video the caller may see: of their organization and, for someone
   * limited to some folders, in one of them. Null otherwise: a video out of
   * reach is "not found", never "forbidden".
   */
  async getVideoFor(videoId: string, principal: Pick<Principal, "orgId" | "folderIds">) {
    const video = await VideoService.getVideoIfOwner(videoId, principal.orgId);
    if (!video || principal.folderIds === null) return video;
    // A file replacement (MKT-44) is in no folder itself: it is where the video it replaces is.
    const placed = video.replacesVideoId
      ? await db.query.videos.findFirst({ columns: { folderId: true }, where: eq(videos.id, video.replacesVideoId) })
      : video;
    return placed && inFolderScope(principal.folderIds, placed.folderId) ? video : null;
  },

  /** The refusal for an upload operation on a video that is no longer a draft, or null while it is one. */
  requireDraft(video: Video) {
    return video.status === "draft" ? null : notDraft();
  },

  /**
   * Start the Multipart Upload on S3, aborting any session started before.
   * The content type is kept on the video: every part URL is signed for it,
   * so storage refuses any other.
   */
  async initMultipart(video: Video, contentType: string) {
    if (!video.masterAccessUrl) throw new Error("Video has no access URL");
    // Starting again abandons the earlier session: abort it, or its parts keep using storage.
    const aborted = await objectStorage().abortOpenMultipartUploads(video.masterAccessUrl);
    if (aborted > 0) console.warn(`[VideoService] Aborted ${String(aborted)} earlier upload session(s) of ${video.id}`);
    const uploadId = await objectStorage().initMultipartUpload(video.masterAccessUrl, contentType);
    await db.update(videos).set({ sourceContentType: contentType }).where(eq(videos.id, video.id));

    return { uploadId };
  },

  /**
   * Presign the upload of one part (a chunk) of a draft's multipart upload.
   * The client must send the returned headers with the PUT.
   */
  async signPart(video: Video, uploadId: string, partNumber: number) {
    const refusal = VideoService.requireDraft(video);
    if (refusal) return refusal;
    if (!video.masterAccessUrl) throw new Error(`Video ${video.id} has no raw storage key`);
    if (!video.sourceContentType) {
      return { ok: false as const, code: 409 as const, error: "Start the upload before signing parts" };
    }
    const url = await objectStorage().signMultipartPart(
      video.masterAccessUrl,
      uploadId,
      partNumber,
      video.sourceContentType,
    );
    return { ok: true as const, url, headers: { "Content-Type": video.sourceContentType } };
  },

  /**
   * Finish a draft's multipart upload and hand it to the dispatcher:
   * draft → (S3 complete + HEAD, size checked against `UPLOAD_MAX_BYTES`) → uploaded → queued. The status moves are
   * conditional updates, so a concurrent second `complete` cannot re-queue.
   */
  async completeMultipart(video: Video, uploadId: string, parts: { ETag: string; PartNumber: number }[]) {
    if (video.status !== "draft") {
      return notDraft();
    }
    if (!video.masterAccessUrl) throw new Error(`Video ${video.id} has no raw storage key`);

    await objectStorage().completeMultipartUpload(video.masterAccessUrl, uploadId, parts);
    const stored = await objectStorage().stat(video.masterAccessUrl);
    if (!stored) {
      return { ok: false as const, code: 400 as const, error: "Uploaded file not found in storage" };
    }
    const limits = await resolveOrgLimits(video.orgId);
    // Parts are not size-checked as they arrive: the assembled file is, and one over a limit is not kept.
    const refusal =
      stored.size > limits.maxUploadBytes
        ? fileTooLarge(limits.maxUploadBytes)
        : await refuseOverStorageQuota(video.orgId, stored.size, limits);
    if (refusal) {
      await objectStorage().deleteObject(video.masterAccessUrl);
      console.warn(`[VideoService] Deleted the ${String(stored.size)}-byte upload of ${video.id}: ${refusal.error}`);
      return refusal;
    }

    const [uploaded] = await db
      .update(videos)
      .set({ status: "uploaded" })
      .where(and(eq(videos.id, video.id), eq(videos.status, "draft")))
      .returning({ id: videos.id });
    if (!uploaded) {
      return notDraft();
    }
    await db
      .update(videos)
      .set({ status: "queued" })
      .where(and(eq(videos.id, video.id), eq(videos.status, "uploaded")));

    console.warn(`[VideoService] Upload complete, video ${video.id} is queued for dispatch`);
    return { ok: true as const };
  },

  /**
   * List parts of a multipart upload to resume it.
   */
  async listParts(video: Video, uploadId: string) {
    if (!video.masterAccessUrl) throw new Error("Video has no access URL");
    return await objectStorage().listParts(video.masterAccessUrl, uploadId);
  },

  /**
   * Cancel a draft's upload. Only a draft can be cancelled: the update is
   * conditional on it (and on the organization), so an abort racing a
   * completed upload cannot turn a queued or ready video into a failed one.
   */
  async abortMultipart(video: Video, uploadId: string) {
    if (!video.masterAccessUrl) throw new Error("Video has no access URL");
    if (video.status !== "draft") return notDraft();
    await objectStorage().abortMultipartUpload(video.masterAccessUrl, uploadId);

    const aborted = await failVideo(
      video.id,
      UPLOAD_ABORTED_REASON,
      and(eq(videos.orgId, video.orgId), eq(videos.status, "draft")),
    );
    if (!aborted) return notDraft();

    console.warn(`[VideoService] Upload aborted for ${video.id}`);
    return { ok: true as const };
  },

  /**
   * Apply a worker's report. Only a video the worker is working on
   * (`dispatched` or `processing`) takes it, so a late or duplicate report
   * cannot flip a `ready`, `failed` or re-queued video. The status change and
   * the assets it brings are one transaction: a rejected report writes nothing.
   * Returns the status the video had before, so callers can tell a transition
   * from a heartbeat.
   */
  async updateProcessingStatus(
    videoId: string,
    status: "processing" | "ready" | "failed",
    data?: {
      errorReason?: string;
      duration?: number;
      resolution?: string;
      assets?: ProcessingAssetKeys;
      media?: MediaReport;
    },
  ) {
    const outcome = await db.transaction(async (tx) => {
      // Lock the row so the previous status is exact: `video.processing` fires on the transition only.
      const [existing] = await tx
        .select({
          status: videos.status,
          playbackId: videos.playbackId,
          orgId: videos.orgId,
          replacesVideoId: videos.replacesVideoId,
          customPoster: videos.customPoster,
        })
        .from(videos)
        .where(eq(videos.id, videoId))
        .for("update");
      if (!existing) return null;
      if (!WORKER_ACTIVE_STATUSES.has(existing.status)) {
        return { ok: false as const, current: existing.status };
      }
      // A worker token must not point a video at media outside its own folders (another org's, its raw source).
      const misplaced =
        (data?.assets ? misplacedAssetKey(data.assets, existing.orgId, videoId) : null) ??
        (data?.media ? misplacedMediaKey(data.media, existing.orgId, videoId) : null);
      if (misplaced) return { ok: false as const, misplaced };
      await tx
        .update(videos)
        .set({
          status,
          errorReason: data?.errorReason,
          duration: data?.duration,
          resolution: data?.resolution,
          // Source retention counts from here (CFGM-13).
          ...(status === "ready" ? { readyAt: new Date() } : {}),
        })
        .where(eq(videos.id, videoId));
      // An uploaded poster stays; the transcoder's frame waits in storage for when it is removed.
      const reported = existing.customPoster ? { ...data?.assets, thumbnailKey: undefined } : data?.assets;
      if (reported) await VideoService.addProcessingAssets(videoId, reported, tx);
      if (status !== "ready") {
        // The webhook event commits with the change (AI-09). Heartbeats repeat
        // `processing`; only the first report is news.
        const announce = status !== "processing" || existing.status !== "processing";
        const deliveryIds = announce ? await stageVideoEvent(tx, `video.${status}`, videoId) : [];
        return { ok: true as const, previous: existing.status, playbackId: existing.playbackId, deliveryIds };
      }
      return { ok: true as const, previous: existing.status, ...(await recordReady(tx, videoId, existing, data)) };
    });

    if (!outcome) return { ok: false as const, code: 404 as const, error: "Video not found" };
    if (!outcome.ok && "misplaced" in outcome) {
      console.error(
        `[Internal API] Refused a ${status} report for video ${videoId}: ${outcome.misplaced} is outside its folders`,
      );
      return { ok: false as const, code: 400 as const, error: `${outcome.misplaced} is outside the video's folders` };
    }
    if (!outcome.ok) {
      console.warn(`[Internal API] Ignored ${status} report for video ${videoId}: it is already ${outcome.current}`);
      return { ok: false as const, code: 409 as const, error: `Video is ${outcome.current}, not being processed` };
    }

    // After the commit: `ready` makes the video playable, and a re-transcode brings new assets.
    await invalidatePlayable(outcome.playbackId);
    await enqueueDeliveries(outcome.deliveryIds);
    const readyVideoId = "readyVideoId" in outcome ? outcome.readyVideoId : videoId;
    if ("replaced" in outcome && outcome.replaced) await deleteReplacedMedia(readyVideoId, outcome.replaced);
    if ("orphanKeys" in outcome) await deleteFiles(videoId, outcome.orphanKeys);
    // A replacement (MKT-44) is announced on the video it replaced: the draft that carried the file is gone.
    if (status !== "processing" && outcome.previous !== status) await notifyVideoOutcome(readyVideoId, status);
    console.warn(`[Internal API] Video ${videoId} status updated to ${status}`);
    return { ok: true as const, previous: outcome.previous, videoId: readyVideoId };
  },

  /**
   * Record the storyboard a storyboard-only job made for a ready video. The
   * status is left alone, and only a key inside the video's own storyboard
   * folder is accepted. A video that is gone (404) or no longer ready (409)
   * tells the worker its result is no longer wanted. The cached playback
   * lookup is dropped, so `storyboardUrl` shows on the next request.
   */
  /**
   * How the video's running transcode stands: its overall percentage, each
   * rendition's and the time left, read from its BullMQ job, where the worker
   * reports them, and which transcoder has it. The percentage is null when the
   * queue cannot say: the video still shows as processing.
   */
  async presentTranscode(video: Pick<Video, "id" | "requeueCount" | "status" | "transcodeInfo">) {
    if (video.status !== "processing") return { progress: null, transcode: null };
    const [state, error] = await tryCatch(transcodeState(video.id, video.requeueCount));
    if (error) console.error(`[VideoService] Could not read the transcode progress of ${video.id}`, error);
    const info = video.transcodeInfo;
    return {
      progress: state?.progress ?? null,
      transcode: {
        renditions: state?.renditions ?? [],
        etaSeconds: state?.etaSeconds ?? null,
        worker: info?.worker ?? null,
        ffmpegVersion: info?.ffmpegVersion ?? null,
        startedAt: info?.startedAt ?? null,
      },
    };
  },

  /** The transcoder's own notes on this video's jobs, oldest first; empty once a finished job left the queue. */
  async transcodeLog(video: Pick<Video, "id" | "requeueCount">) {
    const lines = await transcodeLog(video.id, video.requeueCount);
    return lines.map((line) => {
      const split = line.indexOf(" ");
      return { at: line.slice(0, split), message: line.slice(split + 1) };
    });
  },

  /**
   * Record what a running transcode reported. `playbackKey` is the master
   * playlist of the renditions uploaded so far: the video plays from then on,
   * before it is `ready`. Only a video being processed takes a report.
   */
  async recordTranscode(
    videoId: string,
    { playbackKey, duration, ...info }: TranscodeInfo & { playbackKey?: string; duration?: number },
  ) {
    const outcome = await db.transaction(async (tx) => {
      const [video] = await tx
        .select({
          status: videos.status,
          orgId: videos.orgId,
          playbackId: videos.playbackId,
          transcodeInfo: videos.transcodeInfo,
        })
        .from(videos)
        .where(eq(videos.id, videoId))
        .for("update");
      if (!video) return { ok: false as const, code: 404 as const, error: "Video not found" };
      if (!WORKER_ACTIVE_STATUSES.has(video.status)) {
        return { ok: false as const, code: 409 as const, error: `Video is ${video.status}, not being processed` };
      }
      if (playbackKey !== undefined && misplacedAssetKey({ playbackKey }, video.orgId, videoId)) {
        return { ok: false as const, code: 400 as const, error: "playbackKey is outside the video's folders" };
      }
      // A report naming the worker opens a new attempt; the later ones add to it.
      const before = info.worker === undefined ? video.transcodeInfo : { startedAt: new Date().toISOString() };
      await tx
        .update(videos)
        .set({
          transcodeInfo: { ...before, ...info },
          duration,
          aspectRatio: info.source && aspectRatioOf(info.source),
        })
        .where(eq(videos.id, videoId));
      if (playbackKey !== undefined) await VideoService.addProcessingAssets(videoId, { playbackKey }, tx);
      return { ok: true as const, playbackId: video.playbackId };
    });
    if (outcome.ok && playbackKey !== undefined) await invalidatePlayable(outcome.playbackId);
    return outcome;
  },

  /**
   * Queue a failed video again from the source file its upload kept. Its
   * re-queue budget starts over and its old jobs are cleared, so the
   * dispatcher runs it as a new video. Refused (409) for a video that is not
   * failed, is in the trash, or whose source is gone (an aborted upload).
   */
  async retry(video: Video) {
    if (video.deletedAt) return refuseRetry("The video is in the trash");
    if (video.status !== "failed") return refuseRetry(`The video is ${video.status}, not failed`);
    if (video.sourceDeletedAt) return refuseRetry(SOURCE_DELETED_MESSAGE);
    const source = video.masterAccessUrl;
    if (!source || !(await objectStorage().objectExists(source))) {
      return refuseRetry("The video's source file is no longer stored");
    }

    await removeFinishedTranscodeJobs(video.id, video.requeueCount);
    const [queued] = await db
      .update(videos)
      .set({ status: "queued", errorReason: null, requeueCount: 0 })
      .where(and(eq(videos.id, video.id), eq(videos.status, "failed"), isNull(videos.deletedAt)))
      .returning({ id: videos.id });
    if (!queued) return refuseRetry("The video changed meanwhile; try again");

    console.warn(`[VideoService] Retrying failed video ${video.id}`);
    return { ok: true as const };
  },

  async recordStoryboard(videoId: string, storyboardKey: string) {
    const video = await db.query.videos.findFirst({
      columns: { id: true, orgId: true, status: true, playbackId: true },
      where: eq(videos.id, videoId),
    });
    if (!video) return { ok: false as const, code: 404 as const, error: "Video not found" };
    const prefix = storyboardPrefix(video.orgId, video.id);
    if (!storyboardKey.startsWith(prefix) || storyboardKey.slice(prefix.length).includes("/")) {
      return {
        ok: false as const,
        code: 400 as const,
        error: "Storyboard key is outside the video's storyboard folder",
      };
    }
    if (video.status !== "ready") {
      return { ok: false as const, code: 409 as const, error: `Video is ${video.status}, not ready` };
    }
    await VideoService.addProcessingAssets(videoId, { storyboardKey });
    // A cached lookup would hide the new storyboard from players until it expired.
    await invalidatePlayable(video.playbackId);
    return { ok: true as const };
  },
};
