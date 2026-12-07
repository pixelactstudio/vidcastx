import { useState } from "react";
import { Link } from "@tanstack/react-router";

import { Alert, AlertDescription, AlertTitle } from "@vidcastx/ui/components/alert";
import { Button } from "@vidcastx/ui/components/button";

import { ConfirmDialog } from "#app/components/confirm-dialog";
import { useDeleteVideoPermanently, useRestoreVideo } from "#app/features/videos/api/video-mutations";

interface TrashedBannerProps {
  videoId: string;
  title: string;
  canManage: boolean;
}

/** Shown on a video's page while it sits in the trash. */
export function TrashedBanner({ videoId, title, canManage }: TrashedBannerProps) {
  const restore = useRestoreVideo();
  const remove = useDeleteVideoPermanently();
  const [confirming, setConfirming] = useState(false);

  return (
    <Alert>
      <AlertTitle>This video is in the trash</AlertTitle>
      <AlertDescription className="flex flex-col gap-3">
        <span>It does not play and is hidden from the library until you restore it.</span>
        <span className="flex flex-wrap gap-2">
          <Button
            size="sm"
            disabled={restore.isPending}
            onClick={() => {
              restore.mutate(videoId);
            }}
          >
            Restore
          </Button>
          {canManage ? (
            <Button
              size="sm"
              variant="destructive"
              onClick={() => {
                setConfirming(true);
              }}
            >
              Delete permanently
            </Button>
          ) : null}
        </span>
      </AlertDescription>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Delete permanently?"
        description={`"${title}" and every stored file will be removed. This cannot be undone.`}
        confirmLabel="Delete permanently"
        destructive
        pending={remove.isPending}
        onConfirm={() => {
          remove.mutate(videoId, {
            onSuccess: () => {
              setConfirming(false);
            },
          });
        }}
      />
    </Alert>
  );
}

export function BackToLibrary({ folderId }: { folderId: string | null }) {
  return (
    <Link
      to="/library"
      search={folderId ? { folder: folderId } : {}}
      className="text-muted-foreground hover:text-foreground text-xs underline-offset-4 hover:underline"
    >
      Back to the library
    </Link>
  );
}
