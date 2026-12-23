import type { ChangeEvent } from "react";
import { useRef } from "react";

import { Button } from "@vidcastx/ui/components/button";

import { ACCEPT_ATTRIBUTE, startReplacementUpload, validateUploadFile } from "#app/features/uploads";
import { useInvalidateVideos, useRetryVideo } from "#app/features/videos/api/video-mutations";
import { failureToast } from "#app/lib/error-notice";

/** Failures on our side: the file is fine, so it can be processed again. Every other one needs another file. */
const RETRYABLE = new Set(["insufficient_storage", "timed_out", "storage_error"]);

interface FailedVideoActionProps {
  video: { id: string; title: string; failureCode?: string | null; canEdit?: boolean };
}

/** What a failed video offers on its card and in the lists: "Try again", or "Replace file". */
export function FailedVideoAction({ video }: FailedVideoActionProps) {
  const input = useRef<HTMLInputElement>(null);
  const retry = useRetryVideo(video.id);
  const invalidate = useInvalidateVideos();

  if (video.canEdit === false) return null;

  function replaceWith(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // The same file must be choosable again after a refusal.
    event.target.value = "";
    if (!file) return;
    const refusal = validateUploadFile(file);
    if (refusal) {
      failureToast("Could not replace the file", refusal);
      return;
    }
    startReplacementUpload({
      videoId: video.id,
      title: video.title,
      file,
      onSettled: () => {
        void invalidate();
      },
    });
  }

  if (video.failureCode && RETRYABLE.has(video.failureCode))
    return (
      <Button
        variant="outline"
        size="xs"
        className="pointer-coarse:h-11"
        disabled={retry.isPending}
        onClick={() => {
          retry.mutate();
        }}
      >
        Try again
      </Button>
    );

  return (
    <>
      <Button
        variant="outline"
        size="xs"
        className="pointer-coarse:h-11"
        onClick={() => {
          input.current?.click();
        }}
      >
        Replace file
      </Button>
      <input
        ref={input}
        type="file"
        accept={ACCEPT_ATTRIBUTE}
        className="hidden"
        aria-label={`New file for ${video.title}`}
        onChange={replaceWith}
      />
    </>
  );
}
