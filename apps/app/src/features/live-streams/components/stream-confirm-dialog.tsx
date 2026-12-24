import { useNavigate } from "@tanstack/react-router";

import type { LiveStream } from "#app/features/live-streams/api/live-stream-queries";
import type { ConfirmableAction } from "#app/features/live-streams/utils/live-status";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { useDeleteLiveStream, useLiveStreamAction } from "#app/features/live-streams/api/live-stream-mutations";

function confirmCopy(action: ConfirmableAction, name: string) {
  if (action === "complete") {
    return {
      title: "End the stream now?",
      description:
        "Viewers see it end, and its recording is finished without waiting for the encoder. The encoder is cut off. Streaming again starts a new session.",
      confirmLabel: "End stream",
    };
  }
  if (action === "disable") {
    return {
      title: "Disable this live stream?",
      description:
        "The live session ends at once, and viewers see the stream as unavailable. Encoders are refused until you enable it again.",
      confirmLabel: "Disable",
    };
  }
  return {
    title: `Delete “${name}”?`,
    description:
      "Its key and its session history are deleted, and the live session ends at once. Recordings stay in the library as videos. This cannot be undone.",
    confirmLabel: "Delete live stream",
  };
}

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

  const copy = action ? confirmCopy(action, stream.name) : null;
  return (
    <ConfirmDialog
      open={copy !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={copy?.title ?? ""}
      description={copy?.description ?? ""}
      confirmLabel={copy?.confirmLabel ?? ""}
      destructive
      pending={complete.isPending || disable.isPending || remove.isPending}
      onConfirm={confirm}
    />
  );
}
