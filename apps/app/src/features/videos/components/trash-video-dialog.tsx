import { useQuery } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";

import { ConfirmDialog } from "#app/components/confirm-dialog";
import { organizationSettingsQueryOptions, useActiveOrg } from "#app/features/organizations";
import { useTrashVideo } from "#app/features/videos/api/video-mutations";
import { trashRetentionDays } from "#app/lib/trash";

interface TrashVideoDialogProps {
  video: { id: string; title: string };
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Asks, moves the video to the trash, and leaves its page for the library. */
export function TrashVideoDialog({ video, open, onOpenChange }: TrashVideoDialogProps) {
  const router = useRouter();
  const trash = useTrashVideo();
  const { id: orgId } = useActiveOrg();
  const days = trashRetentionDays(useQuery(organizationSettingsQueryOptions(orgId)).data);
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Move to the trash?"
      description={`“${video.title}” stops playing right away. It stays in the trash for ${String(days)} days.`}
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
