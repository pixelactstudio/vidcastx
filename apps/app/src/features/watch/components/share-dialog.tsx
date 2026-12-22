import { Share07 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@vidcastx/ui/components/dialog";

import { CopyButton } from "#app/components/copy-button";
import { CopyField } from "#app/components/copy-field";
import { env } from "#app/env";
import { formatDuration } from "#app/lib/format";
import { buildShareLinks, withOptions } from "#app/lib/share-links";

/** "Share": the watch link, and the link that starts where the viewer is now. */
export function ShareDialog({ playbackId, currentTime }: { playbackId: string; currentTime: number }) {
  const { watchUrl } = buildShareLinks(env.VITE_APP_URL, playbackId);
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" />}>
        <Share07 />
        Share
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Share this video</DialogTitle>
          <DialogDescription>Send the link to anyone.</DialogDescription>
        </DialogHeader>
        <CopyField id="watch-link" label="Link" value={watchUrl} />
        {currentTime > 0 ? (
          <div>
            <CopyButton
              value={withOptions(watchUrl, { startAt: currentTime })}
              label={`Copy link at ${formatDuration(currentTime)}`}
            />
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
