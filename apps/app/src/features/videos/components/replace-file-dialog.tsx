import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Film01 } from "@untitledui/icons";

import { videoFileExtension } from "@vidcastx/media-formats";
import { Button } from "@vidcastx/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";
import { FieldError } from "@vidcastx/ui/components/field";
import { FileDropzone } from "@vidcastx/ui/sdk/file-dropzone";

import type { VideoDetail } from "#app/features/videos/types";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { DialogCancel } from "#app/components/dialog-parts";
import { Notice } from "#app/components/notice";
import { useActiveOrg } from "#app/features/organizations";
import { ACCEPT_ATTRIBUTE, startReplacementUpload, validateUploadFile } from "#app/features/uploads";
import { useCancelReplacement } from "#app/features/videos/api/video-mutations";
import { ChosenFile } from "#app/features/videos/components/chosen-file";
import { queryKeys } from "#app/lib/query-keys";

/** Statuses of a replacement no worker has started yet: it can still be cancelled. */
const CANCELLABLE = new Set<VideoDetail["status"]>(["draft", "uploaded", "queued"]);

function noticeTitle(status: VideoDetail["status"]): string {
  if (status === "failed") return "The new file could not be processed";
  if (status === "draft") return "A new file is uploading";
  if (status === "processing") return "A new file is processing";
  return "A new file is waiting for its turn";
}

interface ReplacementNoticeProps {
  videoId: string;
  replacement: NonNullable<VideoDetail["replacement"]>;
  canManage: boolean;
}

/** A new file on its way, or one that failed: the video plays its current file either way (MKT-44). */
export function ReplacementNotice({ videoId, replacement, canManage }: ReplacementNoticeProps) {
  const cancel = useCancelReplacement(videoId);
  const [asking, setAsking] = useState(false);
  const failed = replacement.status === "failed";

  const action = () => {
    if (!canManage || !(failed || CANCELLABLE.has(replacement.status))) return null;
    return (
      <Button
        variant="outline"
        size="xs"
        disabled={cancel.isPending}
        onClick={() => {
          if (failed) cancel.mutate();
          else setAsking(true);
        }}
      >
        {failed ? "Dismiss" : "Cancel replacement"}
      </Button>
    );
  };

  return (
    <>
      <Notice kind={failed ? "error" : "info"} title={noticeTitle(replacement.status)} action={action()}>
        {failed
          ? [replacement.failureReason, "The video keeps playing its current file."].filter(Boolean).join(" ")
          : [
              replacement.filename && `${replacement.filename}.`,
              "The video keeps playing its current file until the new one is ready.",
            ]
              .filter(Boolean)
              .join(" ")}
      </Notice>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title="Cancel the replacement?"
        description={`${replacement.filename ?? "The new file"} is deleted. The video keeps its current file.`}
        cancelLabel="Keep it"
        confirmLabel="Cancel replacement"
        destructive
        pending={cancel.isPending}
        onConfirm={() => {
          cancel.mutate(undefined, {
            onSuccess: () => {
              setAsking(false);
            },
          });
        }}
      />
    </>
  );
}

function ReplaceFileForm({ video, onDone }: { video: VideoDetail; onDone: () => void }) {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

  function choose(chosen: File) {
    const refusal = videoFileExtension(chosen.name)
      ? validateUploadFile(chosen)
      : `“${chosen.name}” is not a video or audio file`;
    setError(refusal);
    setFile(refusal ? null : chosen);
  }

  function replace(chosen: File) {
    const refresh = () => void queryClient.invalidateQueries({ queryKey: [...queryKeys.videos(orgId), video.id] });
    startReplacementUpload({ videoId: video.id, title: video.title, file: chosen, onSettled: refresh });
    // The replacement shows once the API has it; the uploads tray shows the upload itself.
    refresh();
    onDone();
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (file) replace(file);
      }}
    >
      {file ? (
        <ChosenFile
          file={file}
          icon={Film01}
          onRemove={() => {
            setFile(null);
          }}
        />
      ) : (
        <div className="flex flex-col gap-1.5">
          <FileDropzone
            accept={ACCEPT_ATTRIBUTE}
            title="or drop it here"
            description="MP4, MOV, WebM, MKV, MXF, MP3, WAV and similar"
            buttonLabel="Choose a file"
            onFiles={([chosen]) => {
              if (chosen) choose(chosen);
            }}
            onReject={([rejected]) => {
              if (rejected) choose(rejected.file);
            }}
          />
          <FieldError>{error}</FieldError>
        </div>
      )}
      <DialogFooter>
        <DialogCancel />
        <Button type="submit" disabled={!file}>
          Replace file
        </Button>
      </DialogFooter>
    </form>
  );
}

interface ReplaceFileDialogProps {
  video: VideoDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Replace the video's file (MKT-44): the ID, links, captions and uploaded audio tracks stay. */
export function ReplaceFileDialog({ video, open, onOpenChange }: ReplaceFileDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Replace the file</DialogTitle>
          <DialogDescription>
            The video keeps its link, title and playback IDs. It plays its current file until the new one is ready.
          </DialogDescription>
        </DialogHeader>
        <ReplaceFileForm
          video={video}
          onDone={() => {
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
