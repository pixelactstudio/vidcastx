import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Copy01, DotsVertical, FolderDownload, Pin01, Pin02, Play, Trash01 } from "@untitledui/icons";
import { toast } from "sonner";

import { Button } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";

import type { LibraryVideo } from "#app/features/library/types";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { MoveVideoDialog } from "#app/features/library/components/move-video-dialog";
import { useCanManage } from "#app/features/organizations";
import { usePinVideo, useTrashVideo } from "#app/features/videos";

interface VideoActionsMenuProps {
  video: Pick<LibraryVideo, "id" | "title" | "folderId" | "pinned">;
}

async function copyVideoId(videoId: string) {
  try {
    await navigator.clipboard.writeText(videoId);
    toast.success("Video ID copied");
  } catch (error) {
    console.error("could not copy the video id", error);
    toast.error("Could not copy to the clipboard", { duration: Infinity });
  }
}

export function VideoActionsMenu({ video }: VideoActionsMenuProps) {
  const canManage = useCanManage();
  const [moving, setMoving] = useState(false);
  const [trashing, setTrashing] = useState(false);
  const trash = useTrashVideo();
  const pin = usePinVideo();

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              className="text-quaternary"
              aria-label={`Actions for ${video.title}`}
            />
          }
        >
          <DotsVertical />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem render={<Link to="/videos/$videoId" params={{ videoId: video.id }} />}>
            <Play />
            Open
          </DropdownMenuItem>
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

      <MoveVideoDialog
        open={moving}
        onOpenChange={setMoving}
        videoId={video.id}
        title={video.title}
        currentFolderId={video.folderId}
      />
      <ConfirmDialog
        open={trashing}
        onOpenChange={setTrashing}
        title="Move to the trash?"
        description={`"${video.title}" stops playing right away. You can restore it from the trash.`}
        confirmLabel="Move to trash"
        destructive
        pending={trash.isPending}
        onConfirm={() => {
          trash.mutate(video.id, {
            onSuccess: () => {
              setTrashing(false);
            },
          });
        }}
      />
    </>
  );
}
