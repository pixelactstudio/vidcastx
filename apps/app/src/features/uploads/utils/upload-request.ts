import { DEFAULT_MAX_UPLOAD_BYTES, mimeTypeOf, videoFileExtension } from "@vidcastx/media-formats";

// The accepted containers are shared with the API, which enforces them.
export { ACCEPT_ATTRIBUTE } from "@vidcastx/media-formats";

/** Largest file the studio will try to upload (the API refuses larger ones too). */
export const MAX_FILE_BYTES = DEFAULT_MAX_UPLOAD_BYTES;
const MAX_FILENAME_LENGTH = 255;
const MAX_TITLE_LENGTH = 200;

export interface UploadFileInfo {
  name: string;
  type: string;
  size: number;
}

/** Why a file cannot be uploaded, or `null` when it can. */
export function validateUploadFile(file: UploadFileInfo): string | null {
  if (!videoFileExtension(file.name)) {
    return "Choose a video or audio file (MP4, MOV, WebM, MKV, MXF, MP3, WAV and similar).";
  }
  if (file.name.length > MAX_FILENAME_LENGTH) return "The file name is too long.";
  if (file.size === 0) return "The file is empty.";
  if (file.size > MAX_FILE_BYTES) return "The file is larger than 50 GB.";
  return null;
}

/** The type to declare for the upload; browsers leave it empty, or generic, for some containers. */
export function resolveContentType(file: Pick<UploadFileInfo, "name" | "type">): string {
  if (file.type.startsWith("video/") || file.type.startsWith("audio/")) return file.type;
  const extension = videoFileExtension(file.name);
  return extension ? mimeTypeOf(extension) : "video/mp4";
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
