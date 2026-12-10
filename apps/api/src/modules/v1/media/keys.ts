import type { StaticRenditionName } from "@vidcastx/database/schema/media-schema";

/**
 * Storage keys of the media pipeline's files. Each lives in a folder of its
 * own video (`<kind>/<orgId>/<videoId>/`), so deleting a video's folders
 * deletes them, and a worker report can be checked against them.
 */

/** A download of a video (MKT-07), as the transcoder writes it. */
export function staticRenditionKey(orgId: string, videoId: string, name: StaticRenditionName): string {
  return `downloads/${orgId}/${videoId}/${name}`;
}

/** The folder of a video's downloads. */
export function downloadsPrefix(orgId: string, videoId: string): string {
  return `downloads/${orgId}/${videoId}/`;
}

/** The folder of a video's uploaded audio tracks (MKT-09). */
export function audioTracksPrefix(orgId: string, videoId: string): string {
  return `audio-tracks/${orgId}/${videoId}/`;
}

/** The folder one uploaded audio track's file and HLS playlist live in. */
export function audioTrackFolder(orgId: string, videoId: string, trackId: string): string {
  return `${audioTracksPrefix(orgId, videoId)}${trackId}`;
}

/** The folder of the images rendered on request for a video (API-24). */
export function imagesPrefix(orgId: string, videoId: string): string {
  return `images/${orgId}/${videoId}/`;
}

/** One file name: no slash, no `..`, nothing hidden. */
const FILE_NAME = /^[\w-][\w.-]*$/;

/** True when `key` is exactly `<prefix><one file name>`. */
export function isFileIn(key: string, prefix: string): boolean {
  if (!key.startsWith(prefix)) return false;
  const name = key.slice(prefix.length);
  return FILE_NAME.test(name) && !name.includes("..");
}
