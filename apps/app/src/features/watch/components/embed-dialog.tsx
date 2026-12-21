import { CodeXml } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@vidcastx/ui/components/dialog";

import { DialogIconHeader } from "#app/components/dialog-parts";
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
        <CodeXml />
        Embed
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogIconHeader icon={CodeXml}>
          <DialogTitle>Embed this video</DialogTitle>
          <DialogDescription>Copy the code into your own site.</DialogDescription>
        </DialogIconHeader>
        <div className="min-w-0">
          <EmbedCode playbackId={playbackId} video={{ title, aspectRatio }} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
