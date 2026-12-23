import type { Meta, UppyFile } from "@uppy/core";
import AwsS3 from "@uppy/aws-s3";
import Uppy from "@uppy/core";

import type { UploadDraftInput } from "#app/features/uploads/utils/upload-request";
import type { ResumableUpload } from "#app/features/uploads/utils/upload-resume";
import { resumableStore } from "#app/features/uploads/stores/resumable-store";
import { uploadStore } from "#app/features/uploads/stores/upload-store";
import {
  buildCompleteParts,
  buildCreateVideoBody,
  resolveContentType,
} from "#app/features/uploads/utils/upload-request";
import { isSameFile, resumeAction } from "#app/features/uploads/utils/upload-resume";
import { toPercent } from "#app/features/uploads/utils/upload-state";
import { api } from "#app/lib/api";
import { errorMessage, unwrap } from "#app/lib/api-error";
import { createLimiter } from "#app/lib/concurrency";
import { formatBytes } from "#app/lib/format";

const PART_CONCURRENCY = 4;

/** Retries of a failed part or signature before the upload fails (Uppy waits this long, in ms, before each). */
const PART_RETRY_DELAYS = [0, 1000, 3000, 5000, 10_000, 20_000];

/** Uploads that send parts at once; the others wait as `queued`. Each sends `PART_CONCURRENCY` parts. */
const UPLOAD_CONCURRENCY = 2;
const queue = createLimiter(UPLOAD_CONCURRENCY);

/** How long a cancelled upload waits for the server to abort its multipart upload before discarding the draft. */
const ABORT_WAIT_MS = 5000;

/** Running uploads by id, so they can be cancelled. */
const running = new Map<string, Uppy>();
/** Frees the queue slot of a running upload when it is cancelled. */
const releases = new Map<string, () => void>();
/** Uploads the user cancelled; their late rejections are not errors. */
const cancelled = new Set<string>();
/** The file and draft of each upload of this tab, so a failed one can be retried. */
const sources = new Map<string, UploadSource>();

/**
 * What a retry needs: the file and its title, and, before the draft exists, everything needed to
 * create it.
 */
interface UploadSource {
  file: File;
  title: string;
  onSettled?: () => void;
  input?: StartUploadInput;
}

/**
 * The file state `@uppy/aws-s3` resumes a multipart upload from. The plugin keeps it in a file field
 * Uppy's file type does not declare (the plugin itself writes it the same way).
 */
type ResumableFileState = Partial<UppyFile<Meta, Record<string, never>>> & {
  s3Multipart?: { uploadId: string; key: string };
};

interface StartUploadInput extends UploadDraftInput {
  file: File;
  /** Called when the upload ends in any way (finished, failed or cancelled). */
  onSettled?: () => void;
}

function requireUploadId(uploadId: string | undefined): string {
  if (!uploadId) throw new Error("The upload has no multipart upload id");
  return uploadId;
}

/** A promise that resolves when `fire` is called. */
function createSignal(): { promise: Promise<void>; fire: () => void } {
  let resolver: (() => void) | undefined;
  const promise = new Promise<void>((resolve) => {
    resolver = resolve;
  });
  return {
    promise,
    fire: () => {
      resolver?.();
    },
  };
}

interface UploadSession {
  uppy: Uppy;
  /** Resolves once the server has answered the abort of the multipart upload (or at once when none was started). */
  abortSettled: () => Promise<void>;
}

/**
 * An Uppy instance that uploads one file to the given draft video with S3 multipart. Every
 * multipart upload it starts is remembered (`resumableStore`) so it can continue after a refresh.
 */
function createUppy(videoId: string, file: File, title: string): UploadSession {
  const video = api.api.v1.videos({ id: videoId });
  const uppy = new Uppy({ autoProceed: false, restrictions: { maxNumberOfFiles: 1 } });
  let multipartStarted = false;
  const aborted = createSignal();

  uppy.use(AwsS3, {
    shouldUseMultipart: true,
    limit: PART_CONCURRENCY,
    retryDelays: PART_RETRY_DELAYS,
    createMultipartUpload: async (uppyFile) => {
      multipartStarted = true;
      const init = unwrap(
        await video.multipart.init.post({ contentType: resolveContentType(uppyFile), size: file.size }),
      );
      // Uppy wants a key; the API never needs one (it finds the file from the video), so the upload ID stands in.
      const key = init.uploadId;
      resumableStore.save({
        videoId,
        uploadId: init.uploadId,
        key,
        title,
        filename: file.name,
        size: file.size,
        lastModified: file.lastModified,
        savedAt: Date.now(),
      });
      return { uploadId: init.uploadId, key };
    },
    signPart: async (_file, { uploadId, partNumber }) => {
      const signed = unwrap(
        await video.multipart["sign-part"].get({ query: { uploadId: requireUploadId(uploadId), partNumber } }),
      );
      // The URL is signed for these headers (the content type); storage refuses the part without them.
      return { url: signed.url, headers: signed.headers };
    },
    listParts: async (_file, { uploadId }) =>
      unwrap(await video.multipart["list-parts"].get({ query: { uploadId: requireUploadId(uploadId) } })),
    completeMultipartUpload: async (_file, { uploadId, parts }) => {
      unwrap(await video.multipart.complete.post({ uploadId, parts: buildCompleteParts(parts) }));
      return { location: "" };
    },
    abortMultipartUpload: async (_file, { uploadId }) => {
      try {
        unwrap(await video.multipart.abort.delete({ uploadId: requireUploadId(uploadId) }));
      } finally {
        aborted.fire();
      }
    },
  });

  return { uppy, abortSettled: () => (multipartStarted ? aborted.promise : Promise.resolve()) };
}

/**
 * Deletes the draft of a cancelled upload so it does not linger in the
 * library. Waits for the multipart abort first: it needs the draft to exist.
 */
async function discardDraft(videoId: string, abortSettled?: () => Promise<void>): Promise<void> {
  try {
    if (abortSettled)
      await Promise.race([abortSettled(), new Promise((resolve) => setTimeout(resolve, ABORT_WAIT_MS))]);
    unwrap(await api.api.v1.videos({ id: videoId }).permanent.delete());
  } catch (error) {
    console.error(`could not discard the draft ${videoId} of a cancelled upload`, error);
  }
  resumableStore.forget(videoId);
}

/**
 * Uploads `file` into the draft `videoId`. With `resume`, it continues that multipart upload:
 * Uppy lists the parts storage already has and sends only the others.
 */
async function uploadToDraft(
  id: string,
  videoId: string,
  file: File,
  title: string,
  resume: Pick<ResumableUpload, "uploadId" | "key"> | null,
): Promise<void> {
  uploadStore.patch(id, { videoId, status: "uploading", error: null });
  const { uppy, abortSettled } = createUppy(videoId, file, title);
  running.set(id, uppy);
  uppy.on("progress", (percent) => {
    uploadStore.patch(id, { progress: toPercent(percent) });
  });

  try {
    const fileId = uppy.addFile({ name: file.name, type: resolveContentType(file), data: file });
    if (resume) {
      const state: ResumableFileState = { s3Multipart: { uploadId: resume.uploadId, key: resume.key } };
      uppy.setFileState(fileId, state);
    }
    const result = await uppy.upload();
    if (cancelled.has(id)) return;
    if (!result) throw new Error("The upload did not start");
    const failure = result.failed?.[0];
    if (failure) throw new Error(failure.error ?? "The upload failed");
    resumableStore.forget(videoId);
    sources.delete(id);
    uploadStore.patch(id, { status: "complete", progress: 100 });
  } finally {
    running.delete(id);
    uppy.destroy();
    if (cancelled.has(id)) await discardDraft(videoId, abortSettled);
  }
}

async function uploadFile(id: string, input: StartUploadInput): Promise<void> {
  const created = unwrap(await api.api.v1.videos.post(buildCreateVideoBody(input)));
  const videoId = created.data.id;
  if (cancelled.has(id)) {
    uploadStore.patch(id, { videoId });
    await discardDraft(videoId);
    return;
  }
  await uploadToDraft(id, videoId, input.file, input.title, null);
}

/** Runs one upload of this tab when a slot is free, and records how it ended. */
function run(id: string, filename: string, work: () => Promise<void>, onSettled?: () => void): void {
  queue
    .run(async () => {
      // Cancelled while it waited: nothing was created or sent.
      if (cancelled.has(id)) return;
      uploadStore.patch(id, { status: "creating" });
      // A cancelled Uppy upload does not always settle: cancelling frees the slot either way.
      const stopped = new Promise<void>((resolve) => {
        releases.set(id, resolve);
      });
      try {
        await Promise.race([work(), stopped]);
      } finally {
        releases.delete(id);
      }
    })
    .catch((error: unknown) => {
      if (cancelled.has(id)) return;
      console.error(`upload of ${filename} failed`, error);
      uploadStore.patch(id, { status: "error", error: errorMessage(error, "The upload failed") });
    })
    .finally(() => {
      onSettled?.();
    });
}

function addItem(file: File, title: string, videoId: string | null): string {
  const id = crypto.randomUUID();
  uploadStore.add({ id, filename: file.name, title, status: "queued", progress: 0, videoId, error: null });
  return id;
}

/**
 * Starts uploading a video: creates the draft, uploads the file in parts, and
 * asks the API to start processing it. Progress is published to `uploadStore`.
 * Returns the upload's id.
 */
export function startUpload(input: StartUploadInput): string {
  const id = addItem(input.file, input.title, null);
  sources.set(id, { file: input.file, title: input.title, onSettled: input.onSettled, input });
  run(id, input.file.name, () => uploadFile(id, input), input.onSettled);
  return id;
}

/** What replacing a video's file needs: the video, the new file and the upload's label. */
interface StartReplacementInput {
  videoId: string;
  title: string;
  file: File;
  onSettled?: () => void;
}

/**
 * Replaces a ready video's file (MKT-44): starts the replacement, then uploads the new file into it
 * like any upload. The video keeps playing its current file until the new one is ready. Returns
 * the upload's id.
 */
export function startReplacementUpload(input: StartReplacementInput): string {
  const id = addItem(input.file, input.title, null);
  sources.set(id, { file: input.file, title: input.title, onSettled: input.onSettled });
  run(
    id,
    input.file.name,
    async () => {
      const started = unwrap(
        await api.api.v1.videos({ id: input.videoId }).replace.post({ filename: input.file.name }),
      );
      if (cancelled.has(id)) {
        uploadStore.patch(id, { videoId: started.replacementId });
        await discardDraft(started.replacementId);
        return;
      }
      await uploadToDraft(id, started.replacementId, input.file, input.title, null);
    },
    input.onSettled,
  );
  return id;
}

/** The draft's status, or null when it is gone. */
async function draftStatus(videoId: string): Promise<string | null> {
  const response = await api.api.v1.videos({ id: videoId }).get();
  if (response.status === 404) return null;
  return unwrap(response).status;
}

/**
 * Tries a failed upload of this tab again. It continues the multipart upload it had started (only
 * the missing parts are sent), or starts one on the same draft, or creates the draft again.
 */
export function retryUpload(id: string): void {
  const source = sources.get(id);
  const item = uploadStore.getSnapshot().find((upload) => upload.id === id);
  if (!source || item?.status !== "error") return;
  uploadStore.patch(id, { status: "queued", error: null });
  const { videoId } = item;
  run(
    id,
    source.file.name,
    async () => {
      if (!videoId) {
        if (!source.input) throw new Error("The upload cannot be retried; start it again");
        await uploadFile(id, source.input);
        return;
      }
      const remembered = resumableStore.lookup(videoId);
      await uploadToDraft(id, videoId, source.file, source.title, remembered ?? null);
    },
    source.onSettled,
  );
}

/** Which file a remembered upload needs, when `file` is not it; null when it can continue with `file`. */
export function resumeMismatch(upload: ResumableUpload, file: File): string | null {
  return isSameFile(upload, file) ? null : `Choose ${upload.filename}, ${formatBytes(upload.size)}.`;
}

/**
 * Continues an upload a refresh, a closed tab or a lost connection interrupted, with the same file
 * chosen again. Returns the new upload's id, or null when the video no longer waits for it.
 */
export async function resumeUpload(upload: ResumableUpload, file: File): Promise<string | null> {
  const status = await draftStatus(upload.videoId);
  if (resumeAction(status) === "forget") {
    resumableStore.forget(upload.videoId);
    return null;
  }
  const id = addItem(file, upload.title, upload.videoId);
  sources.set(id, { file, title: upload.title });
  run(id, file.name, () => uploadToDraft(id, upload.videoId, file, upload.title, upload));
  return id;
}

/**
 * Gives up an interrupted upload: aborts its multipart upload and deletes its draft, so the
 * library keeps no video that can never finish. A video that is no longer a draft is left alone.
 */
export async function discardInterrupted(upload: ResumableUpload): Promise<void> {
  const status = await draftStatus(upload.videoId);
  if (resumeAction(status) === "forget") {
    resumableStore.forget(upload.videoId);
    return;
  }
  const video = api.api.v1.videos({ id: upload.videoId });
  try {
    unwrap(await video.multipart.abort.delete({ uploadId: upload.uploadId }));
  } catch (error) {
    // Storage may already have dropped the multipart upload; the draft still goes.
    console.warn(`could not abort the multipart upload of ${upload.videoId}`, error);
  }
  await discardDraft(upload.videoId);
}

/** Stops an upload, aborts its multipart upload on the server and deletes its draft video. */
export function cancelUpload(id: string): void {
  cancelled.add(id);
  sources.delete(id);
  uploadStore.patch(id, { status: "cancelled" });
  const uppy = running.get(id);
  if (uppy) {
    uppy.cancelAll();
    releases.get(id)?.();
    return;
  }
  // A failed upload has nothing running: discard its draft directly.
  const item = uploadStore.getSnapshot().find((upload) => upload.id === id);
  const remembered = item?.videoId ? resumableStore.lookup(item.videoId) : undefined;
  if (remembered) void discardInterrupted(remembered);
  else if (item?.videoId) void discardDraft(item.videoId);
}
