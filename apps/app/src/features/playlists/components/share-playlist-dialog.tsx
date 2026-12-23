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

import { CodeBlock } from "#app/components/code-block";
import { CopyField } from "#app/components/copy-field";
import { env } from "#app/env";
import { playlistLinks } from "#app/features/playlists/utils/playlist-links";

/** "Share" for a public playlist: its link, and the iframe that puts it on another site. */
export function SharePlaylistDialog({ playbackId, title }: { playbackId: string; title: string }) {
  const { pageUrl, iframe } = playlistLinks(env.VITE_APP_URL, playbackId, title);
  return (
    <Dialog>
      {/* The negative margins keep the button from making the title's row taller. */}
      <DialogTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Share playlist"
            className="-my-1.5 -mr-2 pointer-coarse:-my-2.5 pointer-coarse:size-11"
          />
        }
      >
        <Share07 />
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Share this playlist</DialogTitle>
          <DialogDescription>Send the link, or embed the playlist on your own site.</DialogDescription>
        </DialogHeader>
        <DialogBody>
          <CopyField id="playlist-link" label="Link" value={pageUrl} />
          <CodeBlock header="Embed code" code={iframe} />
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
