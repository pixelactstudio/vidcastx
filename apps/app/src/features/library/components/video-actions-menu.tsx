import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { FolderInput, MoreHorizontal, Play, Trash2 } from "lucide-react";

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
import { useTrashVideo } from "#app/features/videos";

export function VideoActionsMenu({ video }: { video: LibraryVideo }) {
  const canManage = useCanManage();
  const [moving, setMoving] = useState(false);
  const [trashing, setTrashing] = useState(false);
  const trash = useTrashVideo();

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="secondary"
              size="icon-sm"
              className="opacity-0 group-hover/video:opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100"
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
              setMoving(true);
            }}
          >
            <FolderInput />
            Move to folder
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
