import { Share07 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@vidcastx/ui/components/dialog";

import type { ShareVideo } from "#app/lib/share-links";
import { ShareFields } from "#app/components/share-fields";

interface ShareDialogProps {
  playbackId: string;
  video: ShareVideo;
  /** Where the viewer is, in seconds; 0 offers no "Start at". */
  currentTime: number;
}

/** "Share": the watch link and the embed code. */
export function ShareDialog({ playbackId, video, currentTime }: ShareDialogProps) {
  return (
    <Dialog>
      <DialogTrigger render={<Button />}>
        <Share07 />
        Share
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Share this video</DialogTitle>
          <DialogDescription>Send the link, or embed the video on your own site.</DialogDescription>
        </DialogHeader>
        <DialogBody>
          <ShareFields playbackId={playbackId} video={video} currentTime={currentTime} />
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
