import { useState } from "react";
import { Trash2 } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";

import { ConfirmDialog } from "#app/components/confirm-dialog";
import { useTrashVideo } from "#app/features/videos/api/video-mutations";

interface TrashVideoButtonProps {
  videoId: string;
  title: string;
  /** Runs once the video is in the trash (the page usually leaves for the library). */
  onTrashed: () => void;
}

export function TrashVideoButton({ videoId, title, onTrashed }: TrashVideoButtonProps) {
  const [open, setOpen] = useState(false);
  const trash = useTrashVideo();

  function confirm() {
    trash.mutate(videoId, {
      onSuccess: () => {
        setOpen(false);
        onTrashed();
      },
    });
  }

  return (
    <>
      <Button
        variant="outline"
        className="text-destructive hover:text-destructive"
        onClick={() => {
          setOpen(true);
        }}
      >
        <Trash2 />
        Move to trash
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Move to the trash?"
        description={`"${title}" stops playing right away. You can restore it from the trash.`}
        confirmLabel="Move to trash"
        destructive
        pending={trash.isPending}
        onConfirm={confirm}
      />
    </>
  );
}
