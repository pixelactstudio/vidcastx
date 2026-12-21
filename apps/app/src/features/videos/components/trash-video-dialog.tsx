import { useRouter } from "@tanstack/react-router";

import { ConfirmDialog } from "#app/components/confirm-dialog";
import { useTrashVideo } from "#app/features/videos/api/video-mutations";

interface TrashVideoDialogProps {
  video: { id: string; title: string };
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Asks, moves the video to the trash, and leaves its page for the library. */
export function TrashVideoDialog({ video, open, onOpenChange }: TrashVideoDialogProps) {
  const router = useRouter();
  const trash = useTrashVideo();
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Move to the trash?"
      description={`"${video.title}" stops playing right away. You can restore it from the trash.`}
      confirmLabel="Move to trash"
      destructive
      pending={trash.isPending}
      onConfirm={() => {
        trash.mutate(video.id, {
          onSuccess: () => {
            onOpenChange(false);
            router.history.push("/library");
          },
        });
      }}
    />
  );
}
