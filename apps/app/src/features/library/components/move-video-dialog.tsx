import { MoveDialog } from "#app/features/library/components/move-dialog";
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
  const move = useMoveVideo();
  return (
    <MoveDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Move video"
      description={`Open the folder you want "${title}" in, then choose Move here.`}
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
