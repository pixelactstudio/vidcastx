import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { FileDropzone } from "@vidcastx/ui/sdk/file-dropzone";

import type { VideoDetail } from "#app/features/videos/types";
import { FormError } from "#app/components/form/form-error";
import { useActiveOrg } from "#app/features/organizations";
import { ACCEPT_ATTRIBUTE, startReplacementUpload, validateUploadFile } from "#app/features/uploads";
import { useCancelReplacement } from "#app/features/videos/api/video-mutations";
import { STATUS_LABELS } from "#app/features/videos/utils/video-status";
import { queryKeys } from "#app/lib/query-keys";

/** Statuses of a replacement no worker has started yet: it can still be cancelled. */
const CANCELLABLE = new Set<VideoDetail["status"]>(["draft", "uploaded", "queued", "failed"]);

function PendingReplacement({
  video,
  replacement,
}: {
  video: VideoDetail;
  replacement: NonNullable<VideoDetail["replacement"]>;
}) {
  const cancel = useCancelReplacement(video.id);
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm" role="status">
        New file: {STATUS_LABELS[replacement.status]}
        {replacement.failureReason ? ` (${replacement.failureReason})` : null}. The video keeps playing its current
        file until the new one is ready.
      </p>
      {CANCELLABLE.has(replacement.status) ? (
        <Button
          variant="outline"
          className="self-start"
          disabled={cancel.isPending}
          onClick={() => {
            cancel.mutate();
          }}
        >
          Cancel replacement
        </Button>
      ) : null}
    </div>
  );
}

/**
 * Replace the video's file (MKT-44): the id, playback ID, title, links, captions and uploaded audio
 * tracks stay; the new file plays once it is ready.
 */
export function ReplaceFileCard({ video }: { video: VideoDetail }) {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  const [error, setError] = useState<string | null>(null);

  function replaceWith(file: File) {
    const refusal = validateUploadFile(file);
    setError(refusal);
    if (refusal) return;
    startReplacementUpload({
      videoId: video.id,
      title: video.title,
      file,
      onSettled: () => {
        void queryClient.invalidateQueries({ queryKey: [...queryKeys.videos(orgId), video.id] });
      },
    });
    // The replacement shows once the API has it; the uploads tray shows the upload itself.
    void queryClient.invalidateQueries({ queryKey: [...queryKeys.videos(orgId), video.id] });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Replace file</CardTitle>
        <CardDescription>
          Upload a new file for this video. Its ID, playback ID, links, captions and added audio tracks stay.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {video.replacement ? <PendingReplacement video={video} replacement={video.replacement} /> : null}
        {video.replacement && !CANCELLABLE.has(video.replacement.status) ? null : (
          <FileDropzone
            accept={ACCEPT_ATTRIBUTE}
            title="New file"
            description="Any video or audio file you could upload. It is transcoded like a new upload."
            buttonLabel="Choose file"
            className="py-5"
            onFiles={([chosen]) => {
              if (chosen) replaceWith(chosen);
            }}
            onReject={() => {
              setError("Choose a video or audio file");
            }}
          />
        )}
        <FormError message={error} />
      </CardContent>
    </Card>
  );
}
