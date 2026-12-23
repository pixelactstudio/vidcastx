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

import { CopyButton } from "#app/components/copy-button";
import { env } from "#app/env";
import { playlistLinks } from "#app/features/playlists/utils/playlist-links";

/** "Embed playlist": the iframe that puts the whole playlist on another site. */
export function EmbedPlaylistDialog({ playbackId, title }: { playbackId: string; title: string }) {
  const { iframe } = playlistLinks(env.VITE_APP_URL, playbackId, title);
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" />}>
        <Code02 />
        Embed playlist
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Embed this playlist</DialogTitle>
          <DialogDescription>Copy the code into your own site.</DialogDescription>
        </DialogHeader>
        <pre className="bg-code text-code-foreground border-code-border min-w-0 rounded-lg border p-4 font-mono text-xs break-all whitespace-pre-wrap">
          <code>{iframe}</code>
        </pre>
        <div className="flex justify-end">
          <CopyButton value={iframe} label="Copy embed code" />
        </div>
      </DialogContent>
    </Dialog>
  );
}
