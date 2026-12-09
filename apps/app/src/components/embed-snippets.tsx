import { Label } from "@vidcastx/ui/components/label";
import { Textarea } from "@vidcastx/ui/components/textarea";

import { CopyButton } from "#app/components/copy-button";
import { env } from "#app/env";
import { buildPlayerSnippet, buildShareLinks } from "#app/lib/share-links";

function SnippetField({
  id,
  label,
  value,
  copyLabel,
}: {
  id: string;
  label: string;
  value: string;
  copyLabel: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Textarea id={id} readOnly rows={3} className="font-mono" value={value} />
      <div>
        <CopyButton value={value} label={copyLabel} />
      </div>
    </div>
  );
}

/** The two ways to put a video on another site: the `<iframe>` of the embed page, and the player web component. */
export function EmbedSnippets({ playbackId }: { playbackId: string }) {
  const { iframe } = buildShareLinks(env.VITE_APP_URL, playbackId);
  return (
    <>
      <SnippetField id="embed-code" label="Embed code" value={iframe} copyLabel="Copy embed code" />
      <SnippetField
        id="player-code"
        label="Web component"
        value={buildPlayerSnippet(env.VITE_API_URL, playbackId)}
        copyLabel="Copy web component"
      />
    </>
  );
}
