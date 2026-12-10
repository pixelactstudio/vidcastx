import AwsS3 from "@uppy/aws-s3";
import Uppy from "@uppy/core";

import type { UploadDraftInput } from "#app/features/uploads/utils/upload-request";
import { uploadStore } from "#app/features/uploads/stores/upload-store";
import {
  buildCompleteParts,
  buildCreateVideoBody,
  resolveContentType,
} from "#app/features/uploads/utils/upload-request";
import { toPercent } from "#app/features/uploads/utils/upload-state";
import { api } from "#app/lib/api";
import { errorMessage, unwrap } from "#app/lib/api-error";

const PART_CONCURRENCY = 4;

/** How long a cancelled upload waits for the server to abort its multipart upload before discarding the draft. */
const ABORT_WAIT_MS = 5000;

/** Running uploads by id, so they can be cancelled. */
const running = new Map<string, Uppy>();
/** Uploads the user cancelled; their late rejections are not errors. */
const cancelled = new Set<string>();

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

/** An Uppy instance that uploads one file to the given draft video with S3 multipart. */
function createUppy(videoId: string): UploadSession {
  const video = api.api.v1.videos({ id: videoId });
  const uppy = new Uppy({ autoProceed: false, restrictions: { maxNumberOfFiles: 1 } });
  let multipartStarted = false;
  const aborted = createSignal();

  uppy.use(AwsS3, {
    shouldUseMultipart: true,
    limit: PART_CONCURRENCY,
    createMultipartUpload: async (file) => {
      multipartStarted = true;
      const init = unwrap(
        await video.multipart.init.post({ contentType: resolveContentType(file), size: file.size ?? undefined }),
      );
      // Uppy wants a key; the API never needs one (it finds the file from the video), so the upload ID stands in.
      return { uploadId: init.uploadId, key: init.uploadId };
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
}

async function uploadFile(id: string, input: StartUploadInput): Promise<void> {
  const created = unwrap(await api.api.v1.videos.post(buildCreateVideoBody(input)));
  const videoId = created.data.id;
  if (cancelled.has(id)) {
    uploadStore.patch(id, { videoId });
    await discardDraft(videoId);
    return;
  }
  uploadStore.patch(id, { videoId, status: "uploading" });

  const { uppy, abortSettled } = createUppy(videoId);
  running.set(id, uppy);
  uppy.on("progress", (percent) => {
    uploadStore.patch(id, { progress: toPercent(percent) });
  });

  try {
    uppy.addFile({ name: input.file.name, type: resolveContentType(input.file), data: input.file });
    const result = await uppy.upload();
    if (cancelled.has(id)) return;
    if (!result) throw new Error("The upload did not start");
    const failure = result.failed?.[0];
    if (failure) throw new Error(failure.error ?? "The upload failed");
    uploadStore.patch(id, { status: "complete", progress: 100 });
  } finally {
    running.delete(id);
    uppy.destroy();
    if (cancelled.has(id)) await discardDraft(videoId, abortSettled);
  }
}

/**
 * Starts uploading a video: creates the draft, uploads the file in parts, and
 * asks the API to start processing it. Progress is published to `uploadStore`.
 * Returns the upload's id.
 */
export function startUpload(input: StartUploadInput): string {
  const id = crypto.randomUUID();
  uploadStore.add({
    id,
    filename: input.file.name,
    title: input.title,
    status: "creating",
    progress: 0,
    videoId: null,
    error: null,
  });

  uploadFile(id, input)
    .catch((error: unknown) => {
      if (cancelled.has(id)) return;
      console.error(`upload of ${input.file.name} failed`, error);
      uploadStore.patch(id, { status: "error", error: errorMessage(error, "The upload failed") });
    })
    .finally(() => {
      input.onSettled?.();
    });
  return id;
}

/** Stops an upload, aborts its multipart upload on the server and deletes its draft video. */
export function cancelUpload(id: string): void {
  cancelled.add(id);
  uploadStore.patch(id, { status: "cancelled" });
  running.get(id)?.cancelAll();
}
