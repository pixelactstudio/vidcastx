/**
 * The media files Vidcastx accepts as uploads, shared by the API (which
 * enforces them) and the web app (which checks before uploading), so the two
 * can never drift apart. FFmpeg reads every one of these containers. Audio
 * files become audio-only videos (TX-30), and are the files an alternate
 * audio track is uploaded as (MKT-09).
 */

/** Accepted container extensions, lower case, each with the MIME type to declare when the browser gives none. */
const MIME_BY_EXTENSION = {
  "3gp": "video/3gpp",
  avi: "video/x-msvideo",
  dv: "video/x-dv",
  f4v: "video/x-f4v",
  flv: "video/x-flv",
  m2ts: "video/mp2t",
  m4v: "video/x-m4v",
  mkv: "video/x-matroska",
  mov: "video/quicktime",
  mp4: "video/mp4",
  mpeg: "video/mpeg",
  mpg: "video/mpeg",
  mts: "video/mp2t",
  mxf: "application/mxf",
  ogv: "video/ogg",
  ts: "video/mp2t",
  vob: "video/mpeg",
  webm: "video/webm",
  wmv: "video/x-ms-wmv",
  aac: "audio/aac",
  flac: "audio/flac",
  m4a: "audio/mp4",
  mp3: "audio/mpeg",
  oga: "audio/ogg",
  ogg: "audio/ogg",
  opus: "audio/ogg",
  wav: "audio/wav",
} as const satisfies Record<string, string>;

export type VideoExtension = keyof typeof MIME_BY_EXTENSION;

export const VIDEO_EXTENSIONS: readonly VideoExtension[] = Object.keys(MIME_BY_EXTENSION).filter((extension) =>
  isVideoExtension(extension),
);

/** The `accept` attribute of a file input that takes every accepted video. */
export const ACCEPT_ATTRIBUTE = VIDEO_EXTENSIONS.map((extension) => `.${extension}`).join(",");

/** Largest upload, in bytes: 50 GiB. The API's UPLOAD_MAX_BYTES defaults to it. */
export const DEFAULT_MAX_UPLOAD_BYTES = 50 * 1024 ** 3;

function isVideoExtension(extension: string): extension is VideoExtension {
  return Object.hasOwn(MIME_BY_EXTENSION, extension);
}

/**
 * The lower-cased extension of a file name when it is an accepted video
 * container, or null (no extension, or another kind of file). The result is
 * safe to embed in a storage key.
 */
export function videoFileExtension(filename: string): VideoExtension | null {
  const dot = filename.lastIndexOf(".");
  if (dot <= 0) return null;
  const extension = filename.slice(dot + 1).toLowerCase();
  return isVideoExtension(extension) ? extension : null;
}

/** The MIME type to declare for an accepted extension. */
export function mimeTypeOf(extension: VideoExtension): string {
  return MIME_BY_EXTENSION[extension];
}
