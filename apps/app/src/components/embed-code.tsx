import { useState } from "react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@vidcastx/ui/components/tabs";

import type { MarkupKind } from "#app/lib/highlight-markup";
import type { EmbedOptions, ShareVideo } from "#app/lib/share-links";
import { CodeBlock } from "#app/components/code-block";
import { env } from "#app/env";
import { highlightMarkup } from "#app/lib/highlight-markup";
import { buildEmbedCode } from "#app/lib/share-links";

const COLORS = {
  plain: undefined,
  tag: "text-code-accent",
  attribute: "text-code-key",
  string: "text-code-string",
} as const satisfies Record<MarkupKind, string | undefined>;

interface EmbedCodeProps {
  playbackId: string;
  video: ShareVideo;
  options?: EmbedOptions;
}

/** The ways to put a video on another site, each ready to copy: web component, React, iframe and oEmbed. */
export function EmbedCode({ playbackId, video, options = {} }: EmbedCodeProps) {
  const snippets = buildEmbedCode({
    appUrl: env.VITE_APP_URL,
    apiUrl: env.VITE_API_URL,
    playbackId,
    video,
    options,
  });
  const [shown, setShown] = useState("HTML");
  const code = snippets.find((snippet) => snippet.name === shown)?.code ?? "";

  return (
    <Tabs
      value={shown}
      onValueChange={(next) => {
        setShown(String(next));
      }}
      className="min-w-0 gap-0"
    >
      <CodeBlock
        code={code}
        header={
          <TabsList aria-label="Embed code" className="shadow-none">
            {snippets.map((snippet) => (
              <TabsTrigger key={snippet.name} value={snippet.name} className="h-9.75 pb-0 text-xs">
                {snippet.name}
              </TabsTrigger>
            ))}
          </TabsList>
        }
      >
        <TabsContent value={shown}>
          <pre className="leading-4.5">
            <code>
              {highlightMarkup(code).map((token, index) => (
                <span key={index} className={COLORS[token.kind]}>
                  {token.text}
                </span>
              ))}
            </code>
          </pre>
        </TabsContent>
      </CodeBlock>
    </Tabs>
  );
}
