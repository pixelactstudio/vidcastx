import { Code02 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@vidcastx/ui/components/dialog";

import { EmbedCode } from "#app/components/embed-code";

interface EmbedDialogProps {
  playbackId: string;
  title: string;
  aspectRatio: string | null;
}

/** "Embed": the ways to put this video on another site. */
export function EmbedDialog({ playbackId, title, aspectRatio }: EmbedDialogProps) {
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" />}>
        <Code02 />
        Embed
      </DialogTrigger>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Embed this video</DialogTitle>
          <DialogDescription>Copy the code into your own site.</DialogDescription>
        </DialogHeader>
        <div className="min-w-0">
          <EmbedCode playbackId={playbackId} video={{ title, aspectRatio }} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
