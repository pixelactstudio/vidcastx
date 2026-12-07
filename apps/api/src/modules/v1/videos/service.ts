import { objectStorage } from "@server/lib/object-storage";

import { and, desc, eq, isNotNull, isNull, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { assets, videos } from "@vidcastx/database/schema/video-schema";
import { generateId } from "@vidcastx/database/utils/id";

import { presentVideo, UPLOAD_ABORTED_REASON } from "./presenter";

type Video = typeof videos.$inferSelect;

export const VideoService = {
  /**
   * Create a Video Draft and generate the S3 Key
   */
  async createDraft(
    userId: string,
    orgId: string,
    data: { filename: string; title?: string; folderId?: string | null },
  ) {
    const videoId = generateId("vid");
    const extension = data.filename.split(".").pop();
    const s3Key = `raw/${orgId}/${videoId}.${extension}`;

    const [video] = await db
      .insert(videos)
      .values({
        id: videoId,
        orgId,
        uploaderId: userId,
        title: data.title ?? data.filename,
        status: "draft",
        masterAccessUrl: s3Key,
        folderId: data.folderId ?? null,
      })
      .returning();

    return video ? presentVideo(video) : null;
  },

  /**
   * List videos for an organization, excluding soft-deleted rows.
   */
  async listByOrg(orgId: string, page: number, limit: number, options: { trashed: boolean }) {
    const offset = (page - 1) * limit;
    const where = and(
      eq(videos.orgId, orgId),
      options.trashed ? isNotNull(videos.deletedAt) : isNull(videos.deletedAt),
    );

    const [rows, totalRow] = await Promise.all([
      db.query.videos.findMany({
        where,
        orderBy: options.trashed ? [desc(videos.deletedAt)] : [desc(videos.createdAt)],
        limit,
        offset,
        with: {
          assets: {
            columns: { type: true, storageKey: true },
          },
        },
      }),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(videos)
        .where(where),
    ]);

    const hydrated = await Promise.all(rows.map(async ({ assets: refs, ...video }) => presentVideo(video, refs)));

    return { videos: hydrated, total: totalRow[0]?.count ?? 0 };
  },

  /** Soft delete: the video leaves the library but stays restorable. */
  async moveToTrash(videoId: string, orgId: string) {
    await db
      .update(videos)
      .set({ deletedAt: new Date() })
      .where(and(eq(videos.id, videoId), eq(videos.orgId, orgId), isNull(videos.deletedAt)));
  },

  async restoreFromTrash(videoId: string, orgId: string) {
    await db
      .update(videos)
      .set({ deletedAt: null })
      .where(and(eq(videos.id, videoId), eq(videos.orgId, orgId)));
  },

  /**
   * Insert thumbnail + preview assets produced by the transcoder.
   */
  async addProcessingAssets(
    videoId: string,
    items: { thumbnailKey?: string; previewKey?: string; playbackKey?: string },
  ) {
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
    if (rows.length === 0) return;
    await db.insert(assets).values(rows);
  },

  /**
   * Update editable metadata on a video.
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
    }>,
  ) {
    await db
      .update(videos)
      .set(patch)
      .where(and(eq(videos.id, videoId), eq(videos.orgId, orgId)));
  },

  /**
   * Helper: Ensure user owns video
   * Used in the .derive() middleware to secure routes
   */
  async getVideoIfOwner(videoId: string, orgId: string) {
    const video = await db.query.videos.findFirst({
      where: and(eq(videos.id, videoId), eq(videos.orgId, orgId)),
      with: { assets: { columns: { type: true, storageKey: true } } },
    });
    return video ?? null;
  },

  /**
   * Start the Multipart Upload on S3
   */
  async initMultipart(video: Video, contentType: string) {
    if (!video.masterAccessUrl) throw new Error("Video has no access URL");
    const uploadId = await objectStorage().initMultipartUpload(video.masterAccessUrl, contentType);

    return { uploadId, key: video.masterAccessUrl };
  },

  /**
   * Generate a Presigned URL for a specific chunk (Part)
   */
  async signPart(key: string, uploadId: string, partNumber: number) {
    return await objectStorage().signMultipartPart(key, uploadId, partNumber);
  },

  async completeMultipart(video: Video, uploadId: string, parts: { ETag: string; PartNumber: number }[]) {
    if (!video.masterAccessUrl) throw new Error("Video has no access URL");
    await objectStorage().completeMultipartUpload(video.masterAccessUrl, uploadId, parts);

    await db.update(videos).set({ status: "queued" }).where(eq(videos.id, video.id));

    console.warn(`[VideoService] Upload complete, video ${video.id} is queued for dispatch`);

    return { status: "success", videoId: video.id };
  },

  /**
   * List parts of a multipart upload to resume it.
   */
  async listParts(video: Video, uploadId: string) {
    if (!video.masterAccessUrl) throw new Error("Video has no access URL");
    return await objectStorage().listParts(video.masterAccessUrl, uploadId);
  },

  async abortMultipart(video: Video, uploadId: string) {
    if (!video.masterAccessUrl) throw new Error("Video has no access URL");
    await objectStorage().abortMultipartUpload(video.masterAccessUrl, uploadId);

    await db
      .update(videos)
      .set({ status: "failed", errorReason: UPLOAD_ABORTED_REASON })
      .where(eq(videos.id, video.id));

    console.warn(`[VideoService] Upload aborted for ${video.id}`);
    return { status: "success", videoId: video.id };
  },

  async updateProcessingStatus(
    videoId: string,
    status: "processing" | "ready" | "failed",
    data?: {
      errorReason?: string;
      duration?: number;
      resolution?: string;
    },
  ) {
    await db
      .update(videos)
      .set({
        status,
        errorReason: data?.errorReason,
        duration: data?.duration,
        resolution: data?.resolution,
      })
      .where(eq(videos.id, videoId));

    console.warn(`[Internal API] Video ${videoId} status updated to ${status}`);
    return { success: true };
  },
};
