/** Storage keys a transcode job reports when the video is ready. */
export interface ProcessingAssetKeys {
  thumbnailKey?: string;
  previewKey?: string;
  playbackKey?: string;
  audioKey?: string;
  storyboardKey?: string;
}

/** One file name: no slash, no `..`, nothing hidden. */
const FILE_NAME = /^[\w-][\w.-]*$/;
/** A file extension. */
const EXTENSION = /^[a-z0-9]{1,8}$/;

/** True when `key` is exactly `<prefix><one file name>`. */
function isFileIn(key: string, prefix: string): boolean {
  if (!key.startsWith(prefix)) return false;
  const name = key.slice(prefix.length);
  return FILE_NAME.test(name) && !name.includes("..");
}

/** True when `key` is `<base>.<extension>`. */
function isFileNamed(key: string, base: string): boolean {
  return key.startsWith(`${base}.`) && EXTENSION.test(key.slice(base.length + 1));
}

/**
 * Where a video's transcoder output may live, per reported key. Every
 * folder is the video's own (`<kind>/<orgId>/<videoId>`), so a worker
 * token can never point a video at another video's or organization's media.
 */
const RULES: Record<keyof ProcessingAssetKeys, (key: string, orgId: string, videoId: string) => boolean> = {
  playbackKey: (key, orgId, videoId) => isFileIn(key, `processed/${orgId}/${videoId}/`),
  storyboardKey: (key, orgId, videoId) => isFileIn(key, `storyboards/${orgId}/${videoId}/`),
  thumbnailKey: (key, orgId, videoId) => isFileNamed(key, `thumbnails/${orgId}/${videoId}`),
  previewKey: (key, orgId, videoId) => isFileNamed(key, `previews/${orgId}/${videoId}`),
  audioKey: (key, orgId, videoId) => isFileNamed(key, `audio/${orgId}/${videoId}`),
};

const FIELDS = [
  "playbackKey",
  "thumbnailKey",
  "previewKey",
  "audioKey",
  "storyboardKey",
] as const satisfies readonly (keyof ProcessingAssetKeys)[];

/** The first reported key outside the video's own folders, or null when every key is in place. */
export function misplacedAssetKey(
  keys: ProcessingAssetKeys,
  orgId: string,
  videoId: string,
): keyof ProcessingAssetKeys | null {
  for (const field of FIELDS) {
    const key = keys[field];
    if (key !== undefined && !RULES[field](key, orgId, videoId)) return field;
  }
  return null;
}
