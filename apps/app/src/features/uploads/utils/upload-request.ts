/** Container formats the API accepts as uploads (mirrors the API's allowlist). */
export const VIDEO_EXTENSIONS = [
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
] as const;

export const ACCEPT_ATTRIBUTE = VIDEO_EXTENSIONS.map((extension) => `.${extension}`).join(",");

/** Largest file the studio will try to upload. */
export const MAX_FILE_BYTES = 50 * 1024 ** 3;
const MAX_FILENAME_LENGTH = 255;
const MAX_TITLE_LENGTH = 200;

const MIME_BY_EXTENSION: Record<string, string> = {
  "3gp": "video/3gpp",
  avi: "video/x-msvideo",
  flv: "video/x-flv",
  m2ts: "video/mp2t",
  m4v: "video/x-m4v",
  mkv: "video/x-matroska",
  mov: "video/quicktime",
  mp4: "video/mp4",
  mpeg: "video/mpeg",
  mpg: "video/mpeg",
  mts: "video/mp2t",
  ogv: "video/ogg",
  webm: "video/webm",
  wmv: "video/x-ms-wmv",
};

export interface UploadFileInfo {
  name: string;
  type: string;
  size: number;
}

function extensionOf(filename: string): string | null {
  const dot = filename.lastIndexOf(".");
  return dot > 0 ? filename.slice(dot + 1).toLowerCase() : null;
}

/** Why a file cannot be uploaded, or `null` when it can. */
export function validateUploadFile(file: UploadFileInfo): string | null {
  const extension = extensionOf(file.name);
  if (!extension || !(VIDEO_EXTENSIONS as readonly string[]).includes(extension)) {
    return "Choose a video file (MP4, MOV, WebM, MKV and similar).";
  }
  if (file.name.length > MAX_FILENAME_LENGTH) return "The file name is too long.";
  if (file.size === 0) return "The file is empty.";
  if (file.size > MAX_FILE_BYTES) return "The file is larger than 50 GB.";
  return null;
}

/** The `video/*` type to declare for the upload; browsers leave it empty for some containers. */
export function resolveContentType(file: Pick<UploadFileInfo, "name" | "type">): string {
  if (file.type.startsWith("video/")) return file.type;
  const extension = extensionOf(file.name);
  return (extension && MIME_BY_EXTENSION[extension]) || "video/mp4";
}

/** `Team sync.final.mp4` becomes `Team sync.final`. */
export function titleFromFilename(filename: string): string {
  const dot = filename.lastIndexOf(".");
  const base = dot > 0 ? filename.slice(0, dot) : filename;
  return base.trim().slice(0, MAX_TITLE_LENGTH);
}

export interface UploadDraftInput {
  file: Pick<UploadFileInfo, "name" | "type">;
  title: string;
  folderId: string | null;
  visibility: "private" | "public";
  description?: string;
  externalId?: string;
  passthrough?: string;
}

/** The optional text fields of a new video, trimmed; blank ones are left out. */
export function optionalVideoFields(input: Pick<UploadDraftInput, "description" | "externalId" | "passthrough">) {
  const description = input.description?.trim() ?? "";
  const externalId = input.externalId?.trim() ?? "";
  const passthrough = input.passthrough ?? "";
  return {
    ...(description ? { description } : {}),
    ...(externalId ? { externalId } : {}),
    ...(passthrough.trim() ? { passthrough } : {}),
  };
}

/** The body of `POST /v1/videos` for a new upload. */
export function buildCreateVideoBody(input: UploadDraftInput) {
  const title = input.title.trim().slice(0, MAX_TITLE_LENGTH) || titleFromFilename(input.file.name);
  return {
    filename: input.file.name,
    contentType: resolveContentType(input.file),
    title,
    visibility: input.visibility,
    ...(input.folderId ? { folderId: input.folderId } : {}),
    ...optionalVideoFields(input),
  };
}

interface UploadedPart {
  PartNumber?: number | undefined;
  ETag?: string | undefined;
}

/** The parts S3 confirmed, in the shape `multipart/complete` expects, in part order. */
export function buildCompleteParts(parts: readonly UploadedPart[]): { PartNumber: number; ETag: string }[] {
  return parts
    .flatMap((part) =>
      part.PartNumber !== undefined && part.ETag !== undefined
        ? [{ PartNumber: part.PartNumber, ETag: part.ETag }]
        : [],
    )
    .toSorted((a, b) => a.PartNumber - b.PartNumber);
}
