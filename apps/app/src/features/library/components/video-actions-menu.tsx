import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Copy, FolderInput, MoreHorizontal, Pin, PinOff, Play, Trash2 } from "lucide-react";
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
  /** On cards the button shows on hover; in table rows it is always there. */
  alwaysVisible?: boolean;
}

async function copyVideoId(videoId: string) {
  try {
    await navigator.clipboard.writeText(videoId);
    toast.success("Video ID copied");
  } catch (error) {
    console.error("could not copy the video id", error);
    toast.error("Could not copy to the clipboard");
  }
}

export function VideoActionsMenu({ video, alwaysVisible = false }: VideoActionsMenuProps) {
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
              variant={alwaysVisible ? "ghost" : "secondary"}
              size="icon-sm"
              className={
                alwaysVisible
                  ? undefined
                  : "opacity-0 group-hover/video:opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100"
              }
              aria-label={`Actions for ${video.title}`}
            />
          }
        >
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
          <DropdownMenuItem render={<Link to="/videos/$videoId" params={{ videoId: video.id }} />}>
            <Play />
            Open
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              pin.mutate({ videoId: video.id, pinned: !video.pinned });
            }}
          >
            {video.pinned ? <PinOff /> : <Pin />}
            {video.pinned ? "Unpin" : "Pin to the top"}
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              setMoving(true);
            }}
          >
            <FolderInput />
            Move to folder
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              void copyVideoId(video.id);
            }}
          >
            <Copy />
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
                <Trash2 />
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
