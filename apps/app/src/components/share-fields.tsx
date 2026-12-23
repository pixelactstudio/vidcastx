import { useId, useState } from "react";

import { Checkbox } from "@vidcastx/ui/components/checkbox";
import { Label } from "@vidcastx/ui/components/label";
import { SegmentedControl } from "@vidcastx/ui/sdk/segmented-control";

import type { MarkupKind } from "#app/lib/highlight-markup";
import type { EmbedOptions, ShareVideo } from "#app/lib/share-links";
import { CodeBlock } from "#app/components/code-block";
import { CopyField } from "#app/components/copy-field";
import { env } from "#app/env";
import { formatDuration } from "#app/lib/format";
import { highlightMarkup } from "#app/lib/highlight-markup";
import { buildEmbedCode, buildShareLinks, iframeHtml, withOptions } from "#app/lib/share-links";

const SNIPPETS = [
  { value: "responsive", label: "Responsive", language: "HTML" },
  { value: "fixed", label: "Fixed size", language: "HTML" },
  { value: "component", label: "Web component", language: "HTML" },
  { value: "react", label: "React", language: "React" },
  { value: "oembed", label: "oEmbed", language: "oEmbed URL" },
] as const;
type Snippet = (typeof SNIPPETS)[number]["value"];

const COLORS = {
  plain: undefined,
  tag: "text-code-accent",
  attribute: "text-code-key",
  string: "text-code-string",
} as const satisfies Record<MarkupKind, string | undefined>;

function snippetsFor(playbackId: string, video: ShareVideo, options: EmbedOptions): Record<Snippet, string> {
  const [component, react, responsive, oembed] = buildEmbedCode({
    appUrl: env.VITE_APP_URL,
    apiUrl: env.VITE_API_URL,
    playbackId,
    video,
    options,
  });
  const { embedUrl } = buildShareLinks(env.VITE_APP_URL, playbackId);
  const fixed = iframeHtml(
    withOptions(embedUrl, options).replaceAll("&", "&amp;"),
    video.title,
    'width="640" height="360" style="border:0"',
  );
  return { responsive: responsive.code, fixed, component: component.code, react: react.code, oembed: oembed.code };
}

function Tick({ label, checked, onChange }: { label: string; checked: boolean; onChange: (next: boolean) => void }) {
  return (
    <Label className="flex w-fit items-center gap-2 font-medium pointer-coarse:min-h-11">
      <Checkbox checked={checked} onCheckedChange={onChange} />
      {label}
    </Label>
  );
}

interface ShareFieldsProps {
  playbackId: string;
  video: ShareVideo;
  /** Where the player is, in seconds; 0 offers no "Start at". */
  currentTime: number;
  /** The dashboard's Autoplay, Muted and Loop for the embed code. */
  playerTicks?: boolean;
}

/** The body of a "Share" dialog: the watch link, from the current moment if wanted, and the embed code. */
export function ShareFields({ playbackId, video, currentTime, playerTicks = false }: ShareFieldsProps) {
  const labelId = useId();
  // Where the player was when the dialog opened; it plays on behind it.
  const [at] = useState(() => Math.floor(currentTime));
  const [fromThere, setFromThere] = useState(false);
  const [snippet, setSnippet] = useState<Snippet>("responsive");
  const [autoplay, setAutoplay] = useState(false);
  const [muted, setMuted] = useState(false);
  const [loop, setLoop] = useState(false);
  const startAt = fromThere ? at : undefined;
  const { watchUrl } = buildShareLinks(env.VITE_APP_URL, playbackId);
  const code = snippetsFor(playbackId, video, { autoplay, muted, loop, startAt })[snippet];
  const language = SNIPPETS.find((item) => item.value === snippet)?.language;

  return (
    <>
      <div className="flex flex-col gap-3">
        <CopyField id="share-link" label="Link" value={withOptions(watchUrl, { startAt })} />
        {at > 0 ? <Tick label={`Start at ${formatDuration(at)}`} checked={fromThere} onChange={setFromThere} /> : null}
      </div>
      <div className="flex min-w-0 flex-col gap-2">
        <p id={labelId} className="text-foreground text-sm font-medium">
          Embed code
        </p>
        <div className="max-w-full overflow-x-auto">
          <SegmentedControl
            aria-label="Kind of embed code"
            value={snippet}
            onValueChange={setSnippet}
            options={SNIPPETS}
          />
        </div>
        <CodeBlock header={language} code={code}>
          <pre className="break-all whitespace-pre-wrap">
            <code>
              {highlightMarkup(code).map((token, index) => (
                <span key={index} className={COLORS[token.kind]}>
                  {token.text}
                </span>
              ))}
            </code>
          </pre>
        </CodeBlock>
        {playerTicks ? (
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            <Tick
              label="Autoplay"
              checked={autoplay}
              onChange={(next) => {
                setAutoplay(next);
                // Browsers only start a video by themselves without sound.
                if (next) setMuted(true);
              }}
            />
            <Tick label="Muted" checked={muted} onChange={setMuted} />
            <Tick label="Loop" checked={loop} onChange={setLoop} />
          </div>
        ) : null}
      </div>
    </>
  );
}
