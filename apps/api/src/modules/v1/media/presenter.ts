import type { StaticRenditionName, StaticRenditionStatus } from "@vidcastx/database/schema/media-schema";
import { downloadUrl } from "@server/modules/v1/playback/urls";

import { asc, eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { audioTracks, staticRenditions } from "@vidcastx/database/schema/media-schema";

/** One download of a video as clients see it; the storage key stays in the API. */
export interface PublicStaticRendition {
  name: StaticRenditionName;
  status: StaticRenditionStatus;
  byteSize: number | null;
  width: number | null;
  height: number | null;
  /** The playback route that redirects to the file; a signed video's needs `?token=`. Null until ready. */
  url: string | null;
}

/** The downloads of one video, by name. */
export async function presentStaticRenditions(
  videoId: string,
  playbackId: string,
  executor: Pick<typeof db, "select"> = db,
): Promise<PublicStaticRendition[]> {
  const rows = await executor
    .select({
      name: staticRenditions.name,
      status: staticRenditions.status,
      byteSize: staticRenditions.byteSize,
      width: staticRenditions.width,
      height: staticRenditions.height,
    })
    .from(staticRenditions)
    .where(eq(staticRenditions.videoId, videoId))
    .orderBy(asc(staticRenditions.name));
  return rows.map((row) => ({ ...row, url: row.status === "ready" ? downloadUrl(playbackId, row.name) : null }));
}

/** The audio tracks of one video in menu order, as the API returns them; storage keys stay in. */
export async function presentAudioTracks(videoId: string) {
  return db
    .select({
      id: audioTracks.id,
      name: audioTracks.name,
      language: audioTracks.language,
      role: audioTracks.role,
      source: audioTracks.source,
      status: audioTracks.status,
      channels: audioTracks.channels,
      isDefault: audioTracks.isDefault,
      createdAt: audioTracks.createdAt,
    })
    .from(audioTracks)
    .where(eq(audioTracks.videoId, videoId))
    .orderBy(asc(audioTracks.source), asc(audioTracks.position), asc(audioTracks.createdAt));
}

export type PublicAudioTrack = Awaited<ReturnType<typeof presentAudioTracks>>[number];
