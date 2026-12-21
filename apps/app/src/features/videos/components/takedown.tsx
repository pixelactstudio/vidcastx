import { useState } from "react";
import { ShieldAlert, ShieldOff } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@vidcastx/ui/components/alert";
import { Button } from "@vidcastx/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";
import { Field, FieldLabel } from "@vidcastx/ui/components/field";
import { Textarea } from "@vidcastx/ui/components/textarea";

import { DialogIconHeader } from "#app/components/dialog-parts";
import { useTakedown } from "#app/features/videos/api/video-mutations";

/** Shown on a video's page while it is taken down: it plays nowhere (MKT-36). */
export function TakenDownBanner({
  videoId,
  reason,
  canManage,
}: {
  videoId: string;
  reason: string | null;
  canManage: boolean;
}) {
  const takedown = useTakedown(videoId);
  return (
    <Alert variant="destructive">
      <ShieldOff />
      <AlertTitle>This video is taken down</AlertTitle>
      <AlertDescription className="flex flex-col gap-3">
        <span>It does not play on the watch page, in embeds or in playlists.{reason ? ` Reason: ${reason}` : ""}</span>
        {canManage ? (
          <Button
            size="sm"
            variant="outline"
            className="self-start"
            disabled={takedown.isPending}
            onClick={() => {
              takedown.mutate({ action: "reinstate" });
            }}
          >
            Reinstate
          </Button>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}

/** Takes the video down after asking why (owners and admins). */
export function TakedownButton({ videoId }: { videoId: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const takedown = useTakedown(videoId);
  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setOpen(true);
        }}
      >
        <ShieldOff />
        Take down
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogIconHeader icon={ShieldAlert}>
            <DialogTitle>Take this video down?</DialogTitle>
            <DialogDescription>
              It stops playing everywhere until you reinstate it. Its open abuse reports are marked actioned.
            </DialogDescription>
          </DialogIconHeader>
          <Field>
            <FieldLabel htmlFor="takedown-reason">Reason</FieldLabel>
            <Textarea
              id="takedown-reason"
              value={reason}
              placeholder="Shown to your team, never to viewers"
              onChange={(event) => {
                setReason(event.target.value);
              }}
            />
          </Field>
          <DialogFooter>
            <Button
              variant="destructive"
              disabled={reason.trim() === "" || takedown.isPending}
              onClick={() => {
                takedown.mutate(
                  { action: "takedown", reason: reason.trim() },
                  {
                    onSuccess: () => {
                      setOpen(false);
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
    </>
  );
}
