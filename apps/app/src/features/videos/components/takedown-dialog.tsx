import { useState } from "react";
import { Flag } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@vidcastx/ui/components/dialog";
import { Field, FieldDescription, FieldLabel } from "@vidcastx/ui/components/field";
import { Textarea } from "@vidcastx/ui/components/textarea";

import { DialogCancel, DialogIconHeader } from "#app/components/dialog-parts";
import { useTakedown } from "#app/features/videos/api/video-mutations";

interface TakedownDialogProps {
  videoId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Takes the video down after asking why (owners and admins, MKT-36). */
export function TakedownDialog({ videoId, open, onOpenChange }: TakedownDialogProps) {
  const [reason, setReason] = useState("");
  const takedown = useTakedown(videoId);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogIconHeader icon={Flag}>
          <DialogTitle>Take this video down?</DialogTitle>
          <DialogDescription>
            It stops playing on the watch page, in embeds and in playlists. The file and its stats are kept, its open
            abuse reports are marked dealt with, and owners and admins can restore playback.
          </DialogDescription>
        </DialogIconHeader>
        <Field>
          <FieldLabel htmlFor="takedown-reason">Reason</FieldLabel>
          <Textarea
            id="takedown-reason"
            value={reason}
            onChange={(event) => {
              setReason(event.target.value);
            }}
          />
          <FieldDescription>Shown to your team, never to viewers.</FieldDescription>
        </Field>
        <DialogFooter>
          <DialogCancel />
          <Button
            variant="destructive"
            disabled={reason.trim() === "" || takedown.isPending}
            onClick={() => {
              takedown.mutate(
                { action: "takedown", reason: reason.trim() },
                {
                  onSuccess: () => {
                    onOpenChange(false);
                    setReason("");
                  },
                },
              );
            }}
          >
            Take down
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
