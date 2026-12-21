import { CodeXml } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@vidcastx/ui/components/dialog";

import { CopyButton } from "#app/components/copy-button";
import { DialogIconHeader } from "#app/components/dialog-parts";
import { env } from "#app/env";
import { playlistLinks } from "#app/features/playlists/utils/playlist-links";

/** "Embed playlist": the iframe that puts the whole playlist on another site. */
export function EmbedPlaylistDialog({ playbackId, title }: { playbackId: string; title: string }) {
  const { iframe } = playlistLinks(env.VITE_APP_URL, playbackId, title);
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" />}>
        <CodeXml />
        Embed playlist
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogIconHeader icon={CodeXml}>
          <DialogTitle>Embed this playlist</DialogTitle>
          <DialogDescription>Copy the code into your own site.</DialogDescription>
        </DialogIconHeader>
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
