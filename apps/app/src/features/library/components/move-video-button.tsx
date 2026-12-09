import { useState } from "react";
import { FolderInput } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";

import { MoveVideoDialog } from "#app/features/library/components/move-video-dialog";

interface MoveVideoButtonProps {
  videoId: string;
  title: string;
  folderId: string | null;
}

/** "Move" with its folder picker, for a page about one video. */
export function MoveVideoButton({ videoId, title, folderId }: MoveVideoButtonProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setOpen(true);
        }}
      >
        <FolderInput />
        Move
      </Button>
      <MoveVideoDialog
        open={open}
        onOpenChange={setOpen}
        videoId={videoId}
        title={title}
        currentFolderId={folderId}
      />
    </>
  );
}
