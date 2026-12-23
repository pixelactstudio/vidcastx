import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Copy01, DotsVertical, FolderDownload, Pin01, Pin02, Trash01 } from "@untitledui/icons";
import { toast } from "sonner";

import { Button } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";

import type { LibraryVideo } from "#app/features/library/types";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { MoveVideoDialog } from "#app/features/library/components/move-video-dialog";
import { organizationSettingsQueryOptions, useActiveOrg, useCanManage } from "#app/features/organizations";
import { usePinVideo, useTrashVideo } from "#app/features/videos";
import { failureToast } from "#app/lib/error-notice";
import { trashRetentionDays } from "#app/lib/trash";
import { useIsPhone } from "#app/lib/use-media-query";

interface VideoActionsMenuProps {
  video: Pick<LibraryVideo, "id" | "title" | "folderId" | "pinned"> & { canEdit?: boolean };
}

async function copyVideoId(videoId: string) {
  try {
    await navigator.clipboard.writeText(videoId);
    toast.success("Video ID copied");
  } catch (error) {
    console.error("could not copy the video id", error);
    failureToast("Could not copy to the clipboard");
  }
}

/** Asked only once "Move to trash" was chosen, so a list of videos does not ask for the settings. */
function TrashVideoDialog({
  video,
  onOpenChange,
}: {
  video: { id: string; title: string };
  onOpenChange: (open: boolean) => void;
}) {
  const { id: orgId } = useActiveOrg();
  const settings = useQuery(organizationSettingsQueryOptions(orgId));
  const trash = useTrashVideo();
  return (
    <ConfirmDialog
      open
      onOpenChange={onOpenChange}
      title="Move to the trash?"
      description={`“${video.title}” stops playing right away. It stays in the trash for ${String(trashRetentionDays(settings.data))} days.`}
      confirmLabel="Move to trash"
      destructive
      pending={trash.isPending}
      onConfirm={() => {
        trash.mutate(video.id, {
          onSuccess: () => {
            onOpenChange(false);
          },
        });
      }}
    />
  );
}

/** A video's menu. Pin and move need the right to change it, the trash needs an owner or an admin. */
export function VideoActionsMenu({ video }: VideoActionsMenuProps) {
  const canManage = useCanManage();
  const canEdit = video.canEdit !== false;
  const [moving, setMoving] = useState(false);
  const [trashing, setTrashing] = useState(false);
  const pin = usePinVideo();
  // A phone shows the menu as a sheet from below, which says whose menu it is.
  const phone = useIsPhone();

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="icon-xs" aria-label={`Actions for ${video.title}`} />}
        >
          <DotsVertical />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {phone ? (
            <DropdownMenuGroup>
              <DropdownMenuLabel className="text-foreground truncate text-base font-semibold">
                {video.title}
              </DropdownMenuLabel>
            </DropdownMenuGroup>
          ) : null}
          <DropdownMenuItem render={<Link to="/videos/$videoId" params={{ videoId: video.id }} />}>
            <ArrowUpRight />
            Open
          </DropdownMenuItem>
          {canEdit ? (
            <>
              <DropdownMenuItem
                onClick={() => {
                  pin.mutate({ videoId: video.id, pinned: !video.pinned });
                }}
              >
                {video.pinned ? <Pin02 /> : <Pin01 />}
                {video.pinned ? "Unpin" : "Pin to the top"}
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  setMoving(true);
                }}
              >
                <FolderDownload />
                Move to folder
              </DropdownMenuItem>
            </>
          ) : null}
          <DropdownMenuItem
            onClick={() => {
              void copyVideoId(video.id);
            }}
          >
            <Copy01 />
            Copy video ID
          </DropdownMenuItem>
          {canManage ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onClick={() => {
                  setTrashing(true);
                }}
              >
                <Trash01 />
                Move to trash
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      {moving ? (
        <MoveVideoDialog
          open
          onOpenChange={setMoving}
          videoId={video.id}
          title={video.title}
          currentFolderId={video.folderId}
        />
      ) : null}
      {trashing ? <TrashVideoDialog video={video} onOpenChange={setTrashing} /> : null}
    </>
  );
}
