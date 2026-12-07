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

/** An Uppy instance that uploads one file to the given draft video with S3 multipart. */
function createUppy(videoId: string): Uppy {
  const video = api.api.v1.videos({ id: videoId });
  const uppy = new Uppy({ autoProceed: false, restrictions: { maxNumberOfFiles: 1 } });

  uppy.use(AwsS3, {
    shouldUseMultipart: true,
    limit: PART_CONCURRENCY,
    createMultipartUpload: async (file) => {
      const init = unwrap(await video.multipart.init.post({ contentType: resolveContentType(file) }));
      return { uploadId: init.uploadId, key: init.key };
    },
    signPart: async (_file, { uploadId, partNumber }) => {
      const signed = unwrap(
        await video.multipart["sign-part"].get({ query: { uploadId: requireUploadId(uploadId), partNumber } }),
      );
      return { url: signed.url };
    },
    listParts: async (_file, { uploadId }) =>
      unwrap(await video.multipart["list-parts"].get({ query: { uploadId: requireUploadId(uploadId) } })),
    completeMultipartUpload: async (_file, { uploadId, parts }) => {
      unwrap(await video.multipart.complete.post({ uploadId, parts: buildCompleteParts(parts) }));
      return { location: "" };
    },
    abortMultipartUpload: async (_file, { uploadId }) => {
      unwrap(await video.multipart.abort.delete({ uploadId: requireUploadId(uploadId) }));
    },
  });

  return uppy;
}

async function uploadFile(id: string, input: StartUploadInput): Promise<void> {
  const created = unwrap(await api.api.v1.videos.post(buildCreateVideoBody(input)));
  const videoId = created.data.id;
  if (cancelled.has(id)) {
    uploadStore.patch(id, { videoId });
    return;
  }
  uploadStore.patch(id, { videoId, status: "uploading" });

  const uppy = createUppy(videoId);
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

/** Stops an upload and aborts its multipart upload on the server. */
export function cancelUpload(id: string): void {
  cancelled.add(id);
  uploadStore.patch(id, { status: "cancelled" });
  running.get(id)?.cancelAll();
}
