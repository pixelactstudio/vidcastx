import { MoveDialog } from "#app/features/library/components/move-dialog";
import { useMoveVideo } from "#app/features/videos";
import { useIsPhone } from "#app/lib/use-media-query";

interface MoveVideoDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  videoId: string;
  title: string;
  /** The folder the video is in now. */
  currentFolderId: string | null;
}

export function MoveVideoDialog({ open, onOpenChange, videoId, title, currentFolderId }: MoveVideoDialogProps) {
  const move = useMoveVideo();
  // A phone's sheet covers the list it came from, so its title names the video.
  const phone = useIsPhone();
  return (
    <MoveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={phone ? `Move “${title}”` : "Move video"}
      description={phone ? "Open the folder it should go to." : `Open the folder “${title}” should go to.`}
      currentFolderId={currentFolderId}
      pending={move.isPending}
      onMove={(folderId) => {
        move.mutate(
          { videoId, folderId },
          {
            onSuccess: () => {
              onOpenChange(false);
            },
          },
        );
      }}
    />
  );
}
