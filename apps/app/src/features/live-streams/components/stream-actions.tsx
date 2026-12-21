import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Ban, CirclePlay, Square, Trash2, TriangleAlert } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";

import type { LiveStream } from "#app/features/live-streams/api/live-stream-queries";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { Spinner } from "#app/components/spinner";
import { useDeleteLiveStream, useLiveStreamAction } from "#app/features/live-streams/api/live-stream-mutations";
import { isLiveStatus } from "#app/features/live-streams/utils/live-status";

type Confirming = "complete" | "disable" | "delete" | null;

const CONFIRM_COPY = {
  complete: {
    title: "End the session now?",
    description:
      "Viewers see the stream end and its recording is finished, without waiting for the encoder. The encoder is cut off; streaming again starts a new session.",
    confirmLabel: "End now",
  },
  disable: {
    title: "Disable this live stream?",
    description:
      "Encoders are refused until the stream is enabled again. A live session ends at once and viewers see the stream as unavailable.",
    confirmLabel: "Disable",
  },
  delete: {
    title: "Delete this live stream?",
    description:
      "Its key and session history are deleted; recordings stay in the library as videos. A live session ends at once. This cannot be undone.",
    confirmLabel: "Delete live stream",
  },
} as const;

/** Enable, disable, end now and delete: owners and admins only, as on the API. */
export function StreamActions({ stream }: { stream: LiveStream }) {
  const navigate = useNavigate();
  const enable = useLiveStreamAction(stream.id, "enable");
  const disable = useLiveStreamAction(stream.id, "disable");
  const complete = useLiveStreamAction(stream.id, "complete");
  const remove = useDeleteLiveStream(stream.id);
  const [confirming, setConfirming] = useState<Confirming>(null);
  const live = isLiveStatus(stream.status);
  const close = () => {
    setConfirming(null);
  };

  function confirm() {
    if (confirming === "complete") complete.mutate(undefined, { onSuccess: close });
    if (confirming === "disable") disable.mutate(undefined, { onSuccess: close });
    if (confirming === "delete") {
      remove.mutate(undefined, {
        onSuccess: () => {
          close();
          void navigate({ to: "/live/streams" });
        },
      });
    }
  }

  const copy = confirming ? CONFIRM_COPY[confirming] : null;

  return (
    <>
      {live ? (
        <Button
          variant="outline"
          onClick={() => {
            setConfirming("complete");
          }}
        >
          <Square />
          End now
        </Button>
      ) : null}
      {stream.status === "disabled" ? (
        <Button
          variant="outline"
          disabled={enable.isPending}
          onClick={() => {
            enable.mutate();
          }}
        >
          {enable.isPending ? <Spinner /> : <CirclePlay />}
          Enable
        </Button>
      ) : (
        <Button
          variant="outline"
          onClick={() => {
            setConfirming("disable");
          }}
        >
          <Ban />
          Disable
        </Button>
      )}
      <Button
        variant="outline"
        onClick={() => {
          setConfirming("delete");
        }}
      >
        <Trash2 />
        Delete
      </Button>

      <ConfirmDialog
        open={copy !== null}
        onOpenChange={(open) => {
          if (!open) close();
        }}
        icon={TriangleAlert}
        title={copy?.title ?? ""}
        description={copy?.description ?? ""}
        confirmLabel={copy?.confirmLabel ?? ""}
        destructive
        pending={complete.isPending || disable.isPending || remove.isPending}
        onConfirm={confirm}
      />
    </>
  );
}
