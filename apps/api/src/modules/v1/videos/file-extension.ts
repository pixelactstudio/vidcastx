/** Container formats we accept as uploads. Anything else is rejected. */
const VIDEO_EXTENSIONS = new Set([
  "3gp",
  "avi",
  "flv",
  "m2ts",
  "m4v",
  "mkv",
  "mov",
  "mp4",
  "mpeg",
  "mpg",
  "mts",
  "ogv",
  "webm",
  "wmv",
]);

/**
 * The lower-cased extension of an upload's filename, or `null` when it has
 * none or it is not a known video container. The result is safe to embed in
 * a storage key.
 */
export function videoFileExtension(filename: string): string | null {
  const dot = filename.lastIndexOf(".");
  if (dot <= 0) return null;
  const extension = filename.slice(dot + 1).toLowerCase();
  return VIDEO_EXTENSIONS.has(extension) ? extension : null;
}
