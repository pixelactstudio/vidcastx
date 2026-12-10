import { z } from "zod";

/** Where this browser remembers multipart uploads that have not finished. */
export const RESUME_STORAGE_KEY = "vidcastx:uploads";

/** How long an unfinished upload can be resumed. Storage may drop incomplete multipart uploads after that. */
export const RESUME_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const ResumableUploadSchema = z.object({
  videoId: z.string().min(1),
  uploadId: z.string().min(1),
  key: z.string().min(1),
  title: z.string(),
  filename: z.string(),
  size: z.number().int().nonnegative(),
  lastModified: z.number(),
  /** When the multipart upload started (ms since the epoch). */
  savedAt: z.number(),
});

/** A multipart upload this browser started and has not finished: enough to continue it with the same file. */
export type ResumableUpload = z.infer<typeof ResumableUploadSchema>;

/** The part of `File` that identifies it again after a refresh. */
export interface FileIdentity {
  name: string;
  size: number;
  lastModified: number;
}

/** Whether `file` is the file the upload started with (same name, size and modification time). */
export function isSameFile(upload: Pick<ResumableUpload, "filename" | "size" | "lastModified">, file: FileIdentity) {
  return upload.filename === file.name && upload.size === file.size && upload.lastModified === file.lastModified;
}

/** Reads the stored list, dropping anything malformed or older than `RESUME_MAX_AGE_MS`. */
export function parseResumable(raw: string | null, now: number): ResumableUpload[] {
  if (!raw) return [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    console.warn("the remembered uploads are not JSON, starting over", error);
    return [];
  }
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry: unknown) => {
    const parsed = ResumableUploadSchema.safeParse(entry);
    return parsed.success && now - parsed.data.savedAt < RESUME_MAX_AGE_MS ? [parsed.data] : [];
  });
}

/** Adds or replaces the record of `upload.videoId`. */
export function upsertResumable(list: readonly ResumableUpload[], upload: ResumableUpload): ResumableUpload[] {
  return [upload, ...list.filter((entry) => entry.videoId !== upload.videoId)];
}

export function removeResumable(list: readonly ResumableUpload[], videoId: string): ResumableUpload[] {
  return list.filter((entry) => entry.videoId !== videoId);
}

/** The uploads to offer for resuming: remembered, and not running in this tab right now. */
export function interruptedUploads(
  list: readonly ResumableUpload[],
  runningVideoIds: ReadonlySet<string>,
): ResumableUpload[] {
  return list.filter((entry) => !runningVideoIds.has(entry.videoId));
}

/**
 * What to do with a remembered upload once the API says where its video stands: only a `draft`
 * still waits for its file. Any other status means the upload finished (or was cancelled) in a tab
 * that closed before it could forget the record.
 */
export function resumeAction(videoStatus: string | null): "resume" | "forget" {
  return videoStatus === "draft" ? "resume" : "forget";
}

/** Whether closing the page now would interrupt an upload. */
export function shouldWarnBeforeLeaving(statuses: readonly string[]): boolean {
  return statuses.some((status) => status === "creating" || status === "uploading" || status === "queued");
}
