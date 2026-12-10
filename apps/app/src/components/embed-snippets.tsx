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

interface EmbedSnippetsProps {
  playbackId: string;
  /** Names the frame for screen readers. */
  title?: string | null;
  /** Shapes the responsive frame, such as `9:16`. */
  aspectRatio?: string | null;
}

/**
 * The ways to put a video on another site: the `<iframe>` of the embed page (a responsive one that
 * fills its container, and a fixed-size one), and the player web component.
 */
export function EmbedSnippets({ playbackId, title, aspectRatio }: EmbedSnippetsProps) {
  const { iframe, responsiveIframe } = buildShareLinks(env.VITE_APP_URL, playbackId, { title, aspectRatio });
  return (
    <>
      <SnippetField
        id="embed-code-responsive"
        label="Embed code (responsive)"
        value={responsiveIframe}
        copyLabel="Copy responsive embed code"
      />
      <SnippetField id="embed-code" label="Embed code (fixed size)" value={iframe} copyLabel="Copy embed code" />
      <SnippetField
        id="player-code"
        label="Web component"
        value={buildPlayerSnippet(env.VITE_API_URL, playbackId)}
        copyLabel="Copy web component"
      />
    </>
  );
}
