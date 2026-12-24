import type { AudioTrackRole } from "@vidcastx/database/schema/media-schema";
import type { Mp4Support } from "@vidcastx/database/schema/video-schema";
import { inFolderScope, OUTSIDE_FOLDER_SCOPE } from "@server/auth/folder-scope";
import { objectStorage } from "@server/lib/object-storage";
import { invalidatePlayable } from "@server/modules/v1/playback/cache";
import { refuseOverStorageQuota } from "@server/usage/quota";
import { tryCatch } from "@server/utils/try-catch";
import { resolveWatermark } from "@server/watermark/service";
import { enqueueDeliveries } from "@server/webhooks/emit";

import { and, desc, eq, inArray, isNull, ne } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { audioTracks } from "@vidcastx/database/schema/media-schema";
import { videos } from "@vidcastx/database/schema/video-schema";
import { generateId } from "@vidcastx/database/utils/id";
import { videoFileExtension } from "@vidcastx/media-formats";
import { cancelPendingTranscodeJob } from "@vidcastx/queue";

import type { DraftSettings } from "../videos/service";
import type { ReportedStaticRendition } from "./reports";
import { resolveOrgLimits } from "../organization-limits/service";
import { resolveOrgDefaults } from "../organization-settings/service";
import { stageStaticRenditionsReady } from "../videos/events";
import { presentVideo } from "../videos/presenter";
import { VideoService } from "../videos/service";
import { fileTooLarge, refuseDeclaredSize } from "../videos/upload-limits";
import { enqueueMediaJob } from "./jobs";
import { audioTrackFolder, isFileIn, staticRenditionKey } from "./keys";
import { staticRenditionNamesFor } from "./options";
import { presentAudioTracks } from "./presenter";
import { dropStaticRenditions, markStaticRenditionsPreparing, recordStaticRenditions } from "./reports";

type Video = typeof videos.$inferSelect;

/** A refusal, as the routes return it. */
function refuse<Code extends 400 | 404 | 409 | 413 | 503>(code: Code, error: string) {
  return { ok: false as const, code, error };
}

/** Delete files nothing points at any more. Best effort: a leftover costs storage, never playback. */
async function deleteFiles(label: string, keys: string[]): Promise<void> {
  const results = await Promise.allSettled(keys.map(async (key) => objectStorage().deleteObject(key)));
  const failed = results.filter((result) => result.status === "rejected");
  if (failed.length > 0) console.error(`[media] Could not delete old files of ${label}`, failed[0]?.reason);
}

/** Whether the video's source file is still stored, so a job can read it. */
async function sourceIsStored(video: Pick<Video, "masterAccessUrl" | "sourceDeletedAt">): Promise<boolean> {
  if (video.sourceDeletedAt || !video.masterAccessUrl) return false;
  return objectStorage().objectExists(video.masterAccessUrl);
}

/** What an uploaded audio track is, as the client sends it. */
export interface NewAudioTrack {
  filename: string;
  contentType: string;
  size?: number;
  name?: string;
  language?: string | null;
  role?: Extract<AudioTrackRole, "alternate" | "description" | "dub" | "commentary">;
}

/** A clip's range of another video (MKT-28), in seconds. */
export interface ClipInput {
  videoId: string;
  start: number;
  end: number;
}

/** Shortest clip, in seconds: a shorter one would hold less than a segment. */
export const MIN_CLIP_SECONDS = 1;

/** The clip range checked against its parent's length, or why it does not fit. */
export function clipRange(input: Pick<ClipInput, "start" | "end">, duration: number | null) {
  if (input.end - input.start < MIN_CLIP_SECONDS) {
    return { ok: false as const, error: `A clip is at least ${String(MIN_CLIP_SECONDS)} second long, end after start` };
  }
  if (duration !== null && input.start >= duration) {
    return { ok: false as const, error: "The clip starts after the video ends" };
  }
  return { ok: true as const, start: input.start, end: duration === null ? input.end : Math.min(input.end, duration) };
}

/** Why a downloads change could not queue the files. */
export type DownloadsOutcome = "none" | "queued" | "dropped" | "no_source" | "unavailable";

export const MediaService = {
  /**
   * Create a clip (MKT-28): a new video cut server-side from a ready
   * video's kept source, then transcoded like an upload. It is queued at
   * once; its own source is the cut, so it outlives its parent.
   */
  async createClip(
    userId: string | null,
    orgId: string,
    data: DraftSettings & { input: ClipInput },
    folderScope: readonly string[] | null = null,
  ) {
    const parent = await db.query.videos.findFirst({
      where: and(
        eq(videos.id, data.input.videoId),
        eq(videos.orgId, orgId),
        isNull(videos.deletedAt),
        isNull(videos.replacesVideoId),
      ),
    });
    // Someone limited to some folders clips only the videos they can see (MKT-16).
    if (!parent || !inFolderScope(folderScope, parent.folderId)) return refuse(404, "The video to clip was not found");
    if (parent.status !== "ready") return refuse(409, "The video to clip is not ready");
    if (!(await sourceIsStored(parent))) return refuse(409, "The source file of the video to clip is no longer stored");
    const range = clipRange(data.input, parent.duration);
    if (!range.ok) return refuse(400, range.error);
    const settings = await VideoService.withFolderDefaults(orgId, data);
    if (!settings) return refuse(400, "Folder not found");

    const values = VideoService.draftValues(
      userId,
      orgId,
      { ...settings, title: data.title ?? `${parent.title} (clip)`.slice(0, 200) },
      "mp4",
      (await resolveOrgDefaults(orgId)).video,
    );
    if (!inFolderScope(folderScope, values.folderId)) return refuse(400, OUTSIDE_FOLDER_SCOPE);
    const [video] = await db
      .insert(videos)
      .values({ ...values, status: "queued", clipOfId: parent.id, clipStart: range.start, clipEnd: range.end })
      .returning();
    if (!video) throw new Error(`Insert of clip ${values.id} returned no row`);
    console.warn(`[media] Clip ${video.id} of ${parent.id} is queued`);
    return { ok: true as const, video: await presentVideo(video) };
  },

  /**
   * The downloads of a ready video follow a new `mp4Support` (MKT-07):
   * the ones no longer asked for are deleted, the missing ones are queued
   * from the kept source. Nothing happens to a video that is not ready: its
   * transcode reads the setting when it runs.
   */
  async applyMp4Support(video: Video, support: Mp4Support | null): Promise<DownloadsOutcome> {
    if (video.status !== "ready" || video.deletedAt) return "none";
    const effective = support ?? (await resolveOrgDefaults(video.orgId)).media.mp4Support;
    const wanted = staticRenditionNamesFor(effective);
    const dropped = await dropStaticRenditions(video.id, wanted);
    await deleteFiles(video.id, dropped);
    const existing = await db.query.staticRenditions.findMany({
      columns: { name: true, status: true },
      where: (table, { eq: equals }) => equals(table.videoId, video.id),
    });
    const have = new Set(existing.filter((row) => row.status !== "failed").map((row) => row.name));
    const missing = wanted.filter((name) => !have.has(name));
    await invalidatePlayable(video.playbackId);
    if (missing.length === 0) return dropped.length > 0 ? "dropped" : "none";
    if (!(await sourceIsStored(video)) || !video.masterAccessUrl) return "no_source";

    await markStaticRenditionsPreparing(video.id, missing);
    const source = video.masterAccessUrl;
    const [, error] = await tryCatch(
      (async () => {
        // The MP4 carries the watermark as the setting is now (MKT-37).
        const watermark = await resolveWatermark(video.orgId, video.id);
        await enqueueMediaJob({
          kind: "static_renditions",
          videoId: video.id,
          orgId: video.orgId,
          userId: video.uploaderId,
          s3InputKey: source,
          output: { staticRenditions: missing },
          ...(watermark ? { watermark } : {}),
        });
      })(),
    );
    if (error) {
      console.error(`[media] Could not queue the downloads of ${video.id}`, error);
      await recordStaticRenditions(
        db,
        video.id,
        missing.map((name) => ({ name, status: "failed" })),
      );
      return "unavailable";
    }
    return "queued";
  },

  /**
   * Record what a `static_renditions` job made. Only a ready video takes it
   * (404 gone, 409 otherwise: the worker stops), and only keys in the
   * video's downloads folder. Sends `video.static_renditions.ready` when one
   * is ready.
   */
  async recordStaticRenditions(videoId: string, renditions: ReportedStaticRendition[]) {
    const [video] = await db
      .select({ orgId: videos.orgId, status: videos.status, playbackId: videos.playbackId })
      .from(videos)
      .where(eq(videos.id, videoId));
    if (!video) return refuse(404, "Video not found");
    if (video.status !== "ready") return refuse(409, `Video is ${video.status}, not ready`);
    const misplaced = renditions.find(
      (rendition) =>
        rendition.key !== undefined && rendition.key !== staticRenditionKey(video.orgId, videoId, rendition.name),
    );
    if (misplaced) return refuse(400, "A download is outside the video's downloads folder");

    const deliveryIds = await db.transaction(async (tx) => {
      const ready = await recordStaticRenditions(tx, videoId, renditions);
      return ready > 0 ? stageStaticRenditionsReady(tx, videoId) : [];
    });
    await invalidatePlayable(video.playbackId);
    await enqueueDeliveries(deliveryIds);
    return { ok: true as const };
  },

  /** The video's audio tracks, source ones first (TX-30, MKT-09). */
  listAudioTracks(videoId: string) {
    return presentAudioTracks(videoId);
  },

  /**
   * Start an uploaded audio track (MKT-09): a `waiting` track and a URL the
   * client PUTs the file to, then `completeAudioTrack`. Only a ready video
   * that plays a picture and is not encrypted takes one.
   */
  async createAudioTrack(video: Video, input: NewAudioTrack) {
    if (video.status !== "ready") return refuse(409, "The video is not ready");
    if (!video.hasVideo) return refuse(409, "An audio-only video has no alternate audio tracks");
    if (video.encrypted) return refuse(409, "An encrypted video takes no uploaded audio tracks");
    const extension = videoFileExtension(input.filename);
    if (!extension) return refuse(400, "Unsupported file type");
    const limits = await resolveOrgLimits(video.orgId);
    const tooLarge =
      refuseDeclaredSize(input.size, limits.maxUploadBytes) ??
      (await refuseOverStorageQuota(video.orgId, input.size, limits));
    if (tooLarge) return tooLarge;

    const id = generateId("atr");
    const uploadKey = `${audioTrackFolder(video.orgId, video.id, id)}/source.${extension}`;
    const [last] = await db
      .select({ position: audioTracks.position })
      .from(audioTracks)
      .where(eq(audioTracks.videoId, video.id))
      .orderBy(desc(audioTracks.position))
      .limit(1);
    await db.insert(audioTracks).values({
      id,
      videoId: video.id,
      name: input.name ?? input.language ?? input.filename.slice(0, 200),
      language: input.language ?? null,
      role: input.role ?? "alternate",
      source: "upload",
      status: "waiting",
      uploadKey,
      position: (last?.position ?? 0) + 1,
    });
    const url = await objectStorage().signedPutUrl(uploadKey, input.contentType);
    const track = (await presentAudioTracks(video.id)).find((entry) => entry.id === id);
    if (!track) throw new Error(`Audio track ${id} vanished after its insert`);
    return { ok: true as const, track, upload: { url, headers: { "Content-Type": input.contentType } } };
  },

  /** The file of a `waiting` uploaded track is in storage: check its size and queue its packaging. */
  async completeAudioTrack(video: Video, trackId: string) {
    const track = await db.query.audioTracks.findFirst({
      where: and(eq(audioTracks.id, trackId), eq(audioTracks.videoId, video.id), eq(audioTracks.source, "upload")),
    });
    if (!track?.uploadKey) return refuse(404, "Audio track not found");
    if (track.status !== "waiting") return refuse(409, `The audio track is ${track.status}, not waiting for its file`);
    const stored = await objectStorage().stat(track.uploadKey);
    if (!stored) return refuse(400, "Uploaded file not found in storage");
    const limits = await resolveOrgLimits(video.orgId);
    const refusal =
      stored.size > limits.maxUploadBytes
        ? fileTooLarge(limits.maxUploadBytes)
        : await refuseOverStorageQuota(video.orgId, stored.size, limits);
    if (refusal) {
      await objectStorage().deleteObject(track.uploadKey);
      return refusal;
    }

    const [moved] = await db
      .update(audioTracks)
      .set({ status: "preparing" })
      .where(and(eq(audioTracks.id, trackId), eq(audioTracks.status, "waiting")))
      .returning({ id: audioTracks.id });
    if (!moved) return refuse(409, "The audio track changed meanwhile; try again");
    const [, error] = await tryCatch(
      enqueueMediaJob({
        kind: "audio_track",
        videoId: video.id,
        orgId: video.orgId,
        userId: video.uploaderId,
        s3InputKey: track.uploadKey,
        audioTrack: {
          trackId,
          uploadKey: track.uploadKey,
          outputPrefix: audioTrackFolder(video.orgId, video.id, trackId),
        },
      }),
    );
    if (error) {
      console.error(`[media] Could not queue audio track ${trackId} of ${video.id}`, error);
      await db.update(audioTracks).set({ status: "waiting" }).where(eq(audioTracks.id, trackId));
      return refuse(503, "Could not queue the audio track; try again");
    }
    return { ok: true as const };
  },

  /** Record how packaging an uploaded track went; only a `preparing` track of this video takes it. */
  async recordUploadedAudioTrack(
    videoId: string,
    trackId: string,
    result: { status: "ready"; playlistKey: string; channels: number } | { status: "failed"; errorReason: string },
  ) {
    const [row] = await db
      .select({ status: audioTracks.status, orgId: videos.orgId, playbackId: videos.playbackId })
      .from(audioTracks)
      .innerJoin(videos, eq(videos.id, audioTracks.videoId))
      .where(and(eq(audioTracks.id, trackId), eq(audioTracks.videoId, videoId), eq(audioTracks.source, "upload")));
    if (!row) return refuse(404, "Audio track not found");
    if (row.status !== "preparing") return refuse(409, `The audio track is ${row.status}, not being prepared`);
    if (
      result.status === "ready" &&
      !isFileIn(result.playlistKey, `${audioTrackFolder(row.orgId, videoId, trackId)}/`)
    ) {
      return refuse(400, "The playlist is outside the track's folder");
    }
    await db
      .update(audioTracks)
      .set(
        result.status === "ready"
          ? { status: "ready", playlistKey: result.playlistKey, channels: result.channels, errorReason: null }
          : { status: "failed", errorReason: result.errorReason },
      )
      .where(eq(audioTracks.id, trackId));
    await invalidatePlayable(row.playbackId);
    return { ok: true as const };
  },

  /** Change what the player's audio menu shows for a track; `isDefault` clears the flag on the others. */
  async updateAudioTrack(
    video: Video,
    trackId: string,
    patch: { name?: string; language?: string | null; role?: AudioTrackRole; isDefault?: boolean },
  ) {
    const updated = await db.transaction(async (tx) => {
      if (patch.isDefault === true) {
        await tx
          .update(audioTracks)
          .set({ isDefault: false })
          .where(and(eq(audioTracks.videoId, video.id), ne(audioTracks.id, trackId)));
      }
      return tx
        .update(audioTracks)
        .set(patch)
        .where(and(eq(audioTracks.id, trackId), eq(audioTracks.videoId, video.id)))
        .returning({ id: audioTracks.id });
    });
    if (updated.length === 0) return refuse(404, "Audio track not found");
    await invalidatePlayable(video.playbackId);
    return { ok: true as const };
  },

  /** Delete an uploaded track and its files. A source track is part of the file: replace the file instead. */
  async deleteAudioTrack(video: Video, trackId: string) {
    const [deleted] = await db
      .delete(audioTracks)
      .where(and(eq(audioTracks.id, trackId), eq(audioTracks.videoId, video.id), eq(audioTracks.source, "upload")))
      .returning({ id: audioTracks.id });
    if (!deleted) return refuse(404, "Audio track not found, or part of the source file");
    await invalidatePlayable(video.playbackId);
    const [, error] = await tryCatch(
      objectStorage().deletePrefix(`${audioTrackFolder(video.orgId, video.id, trackId)}/`),
    );
    if (error) console.error(`[media] Could not delete the files of audio track ${trackId}`, error);
    return { ok: true as const };
  },

  /**
   * Start replacing a video's file (MKT-44): a hidden draft that carries the
   * new file, uploaded with the usual multipart routes on its id. The video
   * plays its current file until the new one is ready, then swaps, keeping
   * its id, playback ID and links. A replacement not yet being transcoded is
   * discarded for the new one; one being transcoded makes this a 409.
   */
  async startReplacement(video: Video, filename: string) {
    if (video.replacesVideoId) return refuse(409, "This is a replacement; replace the video it replaces");
    if (video.deletedAt) return refuse(409, "The video is in the trash");
    if (video.status !== "ready" && video.status !== "failed") {
      return refuse(409, `The video is ${video.status}; replace it once it is ready or failed`);
    }
    const extension = videoFileExtension(filename);
    if (!extension) return refuse(400, "Unsupported file type");
    const pending = await db
      .select()
      .from(videos)
      .where(and(eq(videos.replacesVideoId, video.id), isNull(videos.deletedAt)));
    if (pending.some((row) => row.status === "dispatched" || row.status === "processing")) {
      return refuse(409, "A replacement is being processed; wait for it to finish");
    }
    await discardReplacements(pending);

    const id = generateId("vid");
    const [replacement] = await db
      .insert(videos)
      .values({
        id,
        orgId: video.orgId,
        uploaderId: video.uploaderId,
        title: video.title,
        visibility: "private",
        status: "draft",
        masterAccessUrl: `raw/${video.orgId}/${id}.${extension}`,
        replacesVideoId: video.id,
        replacementFilename: filename,
        mp4Support: video.mp4Support,
        maxResolution: video.maxResolution,
        posterTime: video.posterTime,
        aiEnabled: false,
      })
      .returning({ id: videos.id, status: videos.status });
    if (!replacement) throw new Error(`Insert of replacement ${id} returned no row`);
    return { ok: true as const, replacement };
  },

  /** Cancel a video's pending replacements that no worker is running. */
  async cancelReplacement(video: Video) {
    const pending = await db
      .select()
      .from(videos)
      .where(
        and(eq(videos.replacesVideoId, video.id), inArray(videos.status, ["draft", "uploaded", "queued", "failed"])),
      );
    await discardReplacements(pending);
    return pending.length;
  },
};

/** Remove replacements that will never swap: their waiting jobs, files and rows. */
async function discardReplacements(rows: Video[]): Promise<void> {
  for (const row of rows) {
    if (row.status === "queued") await cancelPendingTranscodeJob(row.id, row.requeueCount);
    if (row.masterAccessUrl) {
      await objectStorage().abortOpenMultipartUploads(row.masterAccessUrl);
      await objectStorage().deleteObject(row.masterAccessUrl);
    }
    await db.delete(videos).where(eq(videos.id, row.id));
  }
}
