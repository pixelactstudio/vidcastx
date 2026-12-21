import { useNavigate } from "@tanstack/react-router";
import { Ban, Square, Trash2 } from "lucide-react";

import type { LiveStream } from "#app/features/live-streams/api/live-stream-queries";
import type { ConfirmableAction } from "#app/features/live-streams/utils/live-status";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { useDeleteLiveStream, useLiveStreamAction } from "#app/features/live-streams/api/live-stream-mutations";

const CONFIRM_COPY = {
  complete: {
    icon: Square,
    title: "End the session now?",
    description:
      "Viewers see the stream end and its recording is finished, without waiting for the encoder. The encoder is cut off; streaming again starts a new session.",
    confirmLabel: "End now",
  },
  disable: {
    icon: Ban,
    title: "Disable this live stream?",
    description:
      "Encoders are refused until the stream is enabled again. A live session ends at once and viewers see the stream as unavailable.",
    confirmLabel: "Disable",
  },
  delete: {
    icon: Trash2,
    title: "Delete this live stream?",
    description:
      "Its key and session history are deleted; recordings stay in the library as videos. A live session ends at once. This cannot be undone.",
    confirmLabel: "Delete live stream",
  },
} as const;

/** Asks before ending, disabling or deleting a stream, then does it. */
export function StreamConfirmDialog({
  stream,
  action,
  onClose,
}: {
  stream: LiveStream;
  action: ConfirmableAction | null;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const disable = useLiveStreamAction(stream.id, "disable");
  const complete = useLiveStreamAction(stream.id, "complete");
  const remove = useDeleteLiveStream(stream.id);

  function confirm() {
    if (action === "complete") complete.mutate(undefined, { onSuccess: onClose });
    if (action === "disable") disable.mutate(undefined, { onSuccess: onClose });
    if (action === "delete") {
      remove.mutate(undefined, {
        onSuccess: () => {
          onClose();
          void navigate({ to: "/live/streams" });
        },
      });
    }
  }

  const copy = action ? CONFIRM_COPY[action] : null;
  return (
    <ConfirmDialog
      open={copy !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      icon={copy?.icon}
      title={copy?.title ?? ""}
      description={copy?.description ?? ""}
      confirmLabel={copy?.confirmLabel ?? ""}
      destructive
      pending={complete.isPending || disable.isPending || remove.isPending}
      onConfirm={confirm}
    />
  );
}
