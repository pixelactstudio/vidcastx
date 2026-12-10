import type { AudioTrackRole, StaticRenditionName } from "@vidcastx/database/schema/media-schema";
import type { ExtraCodec } from "@vidcastx/queue/types";

import { and, eq, notInArray, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { audioTracks, staticRenditions, videoHlsKeys } from "@vidcastx/database/schema/media-schema";
import { videos } from "@vidcastx/database/schema/video-schema";

import { sealHlsKey } from "./hls-key";
import { isFileIn, staticRenditionKey } from "./keys";

/** One audio track of the source (TX-30), as the transcoder found and packaged it. */
export interface ReportedAudioTrack {
  index: number;
  language: string | null;
  name: string;
  role: AudioTrackRole;
  channels: number;
  isDefault: boolean;
  /** Null for the track muxed into the renditions. */
  playlistKey: string | null;
}

/** One download (MKT-07) as the transcoder made it, or why not. */
export interface ReportedStaticRendition {
  name: StaticRenditionName;
  status: "ready" | "skipped" | "failed";
  key?: string;
  bytes?: number;
  width?: number;
  height?: number;
}

/** The media a transcode's ready report carries beyond its asset keys. */
export interface MediaReport {
  hasVideo?: boolean;
  audioTracks?: ReportedAudioTrack[];
  staticRenditions?: ReportedStaticRendition[];
  /** Hex AES-128 key of an encrypted ladder (MKT-04). */
  encryptionKey?: string;
  codecs?: ExtraCodec[];
}

/** A transaction or the database: whatever writes the report. */
type Executor = Pick<typeof db, "select" | "insert" | "update" | "delete">;

/**
 * The first reported file outside the video's own folders, or null. An
 * audio playlist lives with the ladder; a download in the video's
 * downloads folder, under its own name.
 */
export function misplacedMediaKey(report: MediaReport, orgId: string, videoId: string): string | null {
  for (const track of report.audioTracks ?? []) {
    if (track.playlistKey !== null && !isFileIn(track.playlistKey, `processed/${orgId}/${videoId}/`)) {
      return "audioTracks";
    }
  }
  for (const rendition of report.staticRenditions ?? []) {
    if (rendition.key !== undefined && rendition.key !== staticRenditionKey(orgId, videoId, rendition.name)) {
      return "staticRenditions";
    }
  }
  return null;
}

/**
 * Record the downloads a job made: each reported one replaces the row of
 * its name. A `ready` one without a key is recorded as failed. Returns how
 * many are ready.
 */
export async function recordStaticRenditions(
  executor: Executor,
  videoId: string,
  renditions: ReportedStaticRendition[],
): Promise<number> {
  let ready = 0;
  for (const rendition of renditions) {
    const isReady = rendition.status === "ready" && rendition.key !== undefined;
    if (isReady) ready += 1;
    const values = {
      status: isReady || rendition.status !== "ready" ? rendition.status : ("failed" as const),
      storageKey: isReady ? (rendition.key ?? null) : null,
      byteSize: isReady ? (rendition.bytes ?? null) : null,
      width: isReady ? (rendition.width ?? null) : null,
      height: isReady ? (rendition.height ?? null) : null,
    };
    await executor
      .insert(staticRenditions)
      .values({ videoId, name: rendition.name, ...values })
      .onConflictDoUpdate({
        target: [staticRenditions.videoId, staticRenditions.name],
        set: { ...values, updatedAt: new Date() },
      });
  }
  return ready;
}

/** Replace the video's source audio tracks with the reported ones; uploaded tracks stay. */
async function recordSourceAudioTracks(executor: Executor, videoId: string, tracks: ReportedAudioTrack[]) {
  await executor.delete(audioTracks).where(and(eq(audioTracks.videoId, videoId), eq(audioTracks.source, "source")));
  if (tracks.length === 0) return;
  await executor.insert(audioTracks).values(
    tracks.map((track) => ({
      videoId,
      name: track.name,
      language: track.language,
      role: track.role,
      source: "source" as const,
      status: "ready" as const,
      playlistKey: track.playlistKey,
      channels: track.channels,
      isDefault: track.isDefault,
      position: track.index,
    })),
  );
}

/**
 * Write a ready report's media: source audio tracks, downloads, the HLS key
 * and the video's media columns. A download the new transcode no longer
 * makes is dropped; its stored file is returned for deletion after the
 * commit. Returns the number of ready downloads too, for the webhook.
 */
export async function recordTranscodeMedia(executor: Executor, videoId: string, report: MediaReport) {
  await recordSourceAudioTracks(executor, videoId, report.audioTracks ?? []);

  const reported = (report.staticRenditions ?? []).map((rendition) => rendition.name);
  const dropped = await executor
    .delete(staticRenditions)
    .where(
      and(
        eq(staticRenditions.videoId, videoId),
        reported.length > 0 ? notInArray(staticRenditions.name, reported) : undefined,
      ),
    )
    .returning({ storageKey: staticRenditions.storageKey });
  const readyDownloads = await recordStaticRenditions(executor, videoId, report.staticRenditions ?? []);

  if (report.encryptionKey === undefined) {
    await executor.delete(videoHlsKeys).where(eq(videoHlsKeys.videoId, videoId));
  } else {
    const sealedKey = sealHlsKey(report.encryptionKey, videoId);
    await executor
      .insert(videoHlsKeys)
      .values({ videoId, sealedKey })
      .onConflictDoUpdate({ target: videoHlsKeys.videoId, set: { sealedKey, createdAt: sql`now()` } });
  }

  await executor
    .update(videos)
    .set({
      hasVideo: report.hasVideo ?? true,
      extraCodecs: report.codecs ?? [],
      encrypted: report.encryptionKey !== undefined,
    })
    .where(eq(videos.id, videoId));

  const orphanKeys = dropped.flatMap((row) => (row.storageKey === null ? [] : [row.storageKey]));
  return { readyDownloads, orphanKeys };
}

/** Mark the named downloads `preparing` before a job makes them, so clients see they are coming. */
export async function markStaticRenditionsPreparing(videoId: string, names: StaticRenditionName[]): Promise<void> {
  if (names.length === 0) return;
  await db
    .insert(staticRenditions)
    .values(names.map((name) => ({ videoId, name, status: "preparing" as const })))
    .onConflictDoUpdate({
      target: [staticRenditions.videoId, staticRenditions.name],
      set: { status: "preparing", storageKey: null, byteSize: null, width: null, height: null, updatedAt: new Date() },
    });
}

/** Drop the downloads not in `keep` (an `mp4Support` that asks for fewer); returns their stored files. */
export async function dropStaticRenditions(videoId: string, keep: StaticRenditionName[]): Promise<string[]> {
  const dropped = await db
    .delete(staticRenditions)
    .where(
      and(
        eq(staticRenditions.videoId, videoId),
        keep.length > 0 ? notInArray(staticRenditions.name, keep) : undefined,
      ),
    )
    .returning({ storageKey: staticRenditions.storageKey });
  return dropped.flatMap((row) => (row.storageKey === null ? [] : [row.storageKey]));
}
