import type { CaptionKind, CaptionSource } from "@vidcastx/database/schema/caption-schema";
import { objectStorage } from "@server/lib/object-storage";
import { invalidatePlayable } from "@server/modules/v1/playback/cache";
import { trackAccessibility } from "@server/modules/v1/videos/accessibility-events";
import { emitCaptionsDeleted, emitCaptionsReady } from "@server/modules/v1/videos/events";

import { and, asc, eq, ne } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { captionTracks } from "@vidcastx/database/schema/caption-schema";
import { videos } from "@vidcastx/database/schema/video-schema";

import { byteLength, languageLabel } from "./webvtt";

const VTT_CONTENT_TYPE = "text/vtt; charset=utf-8";

/**
 * Where a caption track's file is stored. The source is part of the key, so
 * a machine-made track never overwrites the file of an uploaded one.
 */
export function captionsStorageKey(orgId: string, videoId: string, language: string, source: CaptionSource): string {
  return `captions/${orgId}/${videoId}/${language}.${source}.vtt`;
}

export interface CaptionTrack {
  language: string;
  label: string;
  source: CaptionSource;
  kind: CaptionKind;
  isDefault: boolean;
  forced: boolean;
  /** Internal only: never put it in a response. */
  storageKey: string;
  /** When a person checked the track; null for a machine-made one nobody checked. */
  reviewedAt: Date | null;
  reviewedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const TRACK_COLUMNS = {
  language: captionTracks.language,
  label: captionTracks.label,
  source: captionTracks.source,
  kind: captionTracks.kind,
  isDefault: captionTracks.isDefault,
  forced: captionTracks.forced,
  storageKey: captionTracks.storageKey,
  reviewedAt: captionTracks.reviewedAt,
  reviewedBy: captionTracks.reviewedBy,
  createdAt: captionTracks.createdAt,
  updatedAt: captionTracks.updatedAt,
};

export interface SaveCaptionTrack {
  orgId: string;
  videoId: string;
  /** BCP 47 tag, already validated. */
  language: string;
  source: CaptionSource;
  /** A checked WebVTT file (see `checkWebVtt`). */
  vtt: string;
  /** Defaults to the language's English name ("English"). */
  label?: string | undefined;
  /**
   * Whether a person checked the track. An upload or an edit is reviewed unless the caller says
   * otherwise; a machine-made track never is.
   */
  reviewed?: boolean | undefined;
  /** The person who uploaded or edited it; null for an API key. */
  reviewedBy?: string | null | undefined;
}

/** A video's caption tracks, oldest first. */
export async function listCaptionTracks(videoId: string): Promise<CaptionTrack[]> {
  return db
    .select(TRACK_COLUMNS)
    .from(captionTracks)
    .where(eq(captionTracks.videoId, videoId))
    .orderBy(asc(captionTracks.createdAt), asc(captionTracks.language));
}

async function findTrack(videoId: string, language: string) {
  const [row] = await db
    .select({ source: captionTracks.source, storageKey: captionTracks.storageKey })
    .from(captionTracks)
    .where(and(eq(captionTracks.videoId, videoId), eq(captionTracks.language, language)))
    .limit(1);
  return row ?? null;
}

/** The watch page and the master playlist list the tracks: drop the cached playback lookup. */
async function forgetPlayback(videoId: string): Promise<void> {
  const [video] = await db
    .select({ playbackId: videos.playbackId })
    .from(videos)
    .where(eq(videos.id, videoId))
    .limit(1);
  if (video) await invalidatePlayable(video.playbackId);
}

/**
 * Store a caption track and send `video.captions.ready`. It replaces the
 * video's track in that language, except that a machine-made track
 * (`generated`, `translated`) never replaces an `uploaded` one: then
 * nothing changes and the result is null.
 */
export async function saveCaptionTrack(input: SaveCaptionTrack): Promise<CaptionTrack | null> {
  return trackAccessibility(input.videoId, async () => storeCaptionTrack(input));
}

async function storeCaptionTrack(input: SaveCaptionTrack): Promise<CaptionTrack | null> {
  const machineMade = input.source !== "uploaded";
  const reviewed = !machineMade && input.reviewed !== false;
  const previous = await findTrack(input.videoId, input.language);
  if (machineMade && previous?.source === "uploaded") return null;

  const storageKey = captionsStorageKey(input.orgId, input.videoId, input.language, input.source);
  await objectStorage().writeObject(storageKey, input.vtt, VTT_CONTENT_TYPE);

  const values = {
    videoId: input.videoId,
    language: input.language,
    label: input.label ?? languageLabel(input.language),
    source: input.source,
    storageKey,
    byteSize: byteLength(input.vtt),
    reviewedAt: reviewed ? new Date() : null,
    reviewedBy: reviewed ? (input.reviewedBy ?? null) : null,
  };
  const [track] = await db
    .insert(captionTracks)
    .values(values)
    .onConflictDoUpdate({
      target: [captionTracks.videoId, captionTracks.language],
      set: { ...values, updatedAt: new Date() },
      // An upload that landed after the check above still wins over a machine track.
      setWhere: machineMade ? ne(captionTracks.source, "uploaded") : undefined,
    })
    .returning(TRACK_COLUMNS);

  if (!track) {
    // The uploaded track's file has another key, so only ours goes.
    await objectStorage().deleteObject(storageKey);
    return null;
  }
  if (previous && previous.storageKey !== storageKey) await objectStorage().deleteObject(previous.storageKey);

  await forgetPlayback(input.videoId);
  await emitCaptionsReady(input.videoId, { language: track.language, label: track.label, source: track.source });
  return track;
}

export interface CaptionTrackSettings {
  label?: string;
  kind?: CaptionKind;
  isDefault?: boolean;
  forced?: boolean;
  /** Mark the track reviewed (by `reviewer`) or not (MKT-10). */
  reviewed?: boolean;
}

/** The columns a settings change writes: `reviewed` becomes the review stamp. */
function settingsColumns(settings: CaptionTrackSettings, reviewer: string | null) {
  const { reviewed, ...rest } = settings;
  if (reviewed === undefined) return rest;
  return reviewed
    ? { ...rest, reviewedAt: new Date(), reviewedBy: reviewer }
    : { ...rest, reviewedAt: null, reviewedBy: null };
}

/**
 * Change how players treat a track (CFGO-05): its label, kind, and whether it is the default or forced.
 * A video has at most one default track, so making one the default clears the flag on the others.
 * Null when the video has no track in that language.
 */
export async function updateCaptionTrack(
  videoId: string,
  language: string,
  settings: CaptionTrackSettings,
  reviewer: string | null = null,
): Promise<CaptionTrack | null> {
  return trackAccessibility(videoId, async () => changeCaptionTrack(videoId, language, settings, reviewer));
}

async function changeCaptionTrack(
  videoId: string,
  language: string,
  settings: CaptionTrackSettings,
  reviewer: string | null,
): Promise<CaptionTrack | null> {
  const track = await db.transaction(async (tx) => {
    if (settings.isDefault === true) {
      await tx
        .update(captionTracks)
        .set({ isDefault: false })
        .where(and(eq(captionTracks.videoId, videoId), ne(captionTracks.language, language)));
    }
    const [updated] = await tx
      .update(captionTracks)
      .set({ ...settingsColumns(settings, reviewer), updatedAt: new Date() })
      .where(and(eq(captionTracks.videoId, videoId), eq(captionTracks.language, language)))
      .returning(TRACK_COLUMNS);
    return updated ?? null;
  });
  if (track) await forgetPlayback(videoId);
  return track;
}

/** Remove a video's track in `language`, its file first, and send `video.captions.deleted`. Returns whether there was one. */
export async function deleteCaptionTrack(videoId: string, language: string): Promise<boolean> {
  return trackAccessibility(videoId, async () => removeCaptionTrack(videoId, language));
}

async function removeCaptionTrack(videoId: string, language: string): Promise<boolean> {
  const track = await findTrack(videoId, language);
  if (!track) return false;
  await objectStorage().deleteObject(track.storageKey);
  await db.delete(captionTracks).where(and(eq(captionTracks.videoId, videoId), eq(captionTracks.language, language)));
  await forgetPlayback(videoId);
  await emitCaptionsDeleted(videoId, { language, label: languageLabel(language), source: track.source });
  return true;
}

/**
 * Remove the video's `generated` tracks in any language but `language`:
 * a new transcript replaces the captions built from the previous one.
 */
export async function removeGeneratedTracksExcept(videoId: string, language: string): Promise<void> {
  await trackAccessibility(videoId, async () => removeStaleGeneratedTracks(videoId, language));
}

async function removeStaleGeneratedTracks(videoId: string, language: string): Promise<void> {
  const stale = await db
    .select({ storageKey: captionTracks.storageKey })
    .from(captionTracks)
    .where(
      and(
        eq(captionTracks.videoId, videoId),
        eq(captionTracks.source, "generated"),
        ne(captionTracks.language, language),
      ),
    );
  if (stale.length === 0) return;
  await Promise.all(stale.map(async (track) => objectStorage().deleteObject(track.storageKey)));
  await db
    .delete(captionTracks)
    .where(
      and(
        eq(captionTracks.videoId, videoId),
        eq(captionTracks.source, "generated"),
        ne(captionTracks.language, language),
      ),
    );
  await forgetPlayback(videoId);
}

/** The WebVTT text of a video's track in `language`, or null when it has none (or its file is gone). */
export async function readCaptionTrack(
  videoId: string,
  language: string,
): Promise<{ track: CaptionTrack; vtt: string } | null> {
  const [track] = await db
    .select(TRACK_COLUMNS)
    .from(captionTracks)
    .where(and(eq(captionTracks.videoId, videoId), eq(captionTracks.language, language)))
    .limit(1);
  if (!track) return null;
  const vtt = await objectStorage().readText(track.storageKey);
  return vtt === null ? null : { track, vtt };
}
