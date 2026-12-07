import { useEffect, useState } from "react";

import { Button } from "@vidcastx/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";

import { FolderPicker } from "#app/features/library/components/folder-picker";
import { useMoveVideo } from "#app/features/videos";

interface MoveVideoDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  videoId: string;
  title: string;
  /** The folder the video is in now. */
  currentFolderId: string | null;
}

export function MoveVideoDialog({ open, onOpenChange, videoId, title, currentFolderId }: MoveVideoDialogProps) {
  const [target, setTarget] = useState<string | null>(currentFolderId);
  const move = useMoveVideo();

  useEffect(() => {
    if (open) setTarget(currentFolderId);
  }, [open, currentFolderId]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Move video</DialogTitle>
          <DialogDescription>Open the folder you want "{title}" in, then choose Move here.</DialogDescription>
        </DialogHeader>
        <FolderPicker value={target} onChange={setTarget} />
        <DialogFooter>
          <Button
            disabled={move.isPending || target === currentFolderId}
            onClick={() => {
              move.mutate(
                { videoId, folderId: target },
                {
                  onSuccess: () => {
                    onOpenChange(false);
                  },
                },
              );
            }}
          >
            Move here
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
