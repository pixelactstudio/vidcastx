import { useState } from "react";
import { Check, Copy } from "lucide-react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@vidcastx/ui/components/tabs";

import type { MarkupKind } from "#app/lib/highlight-markup";
import type { EmbedOptions, ShareVideo } from "#app/lib/share-links";
import { env } from "#app/env";
import { highlightMarkup } from "#app/lib/highlight-markup";
import { buildEmbedCode } from "#app/lib/share-links";
import { useCopy } from "#app/lib/use-copy";

const COLORS = {
  plain: undefined,
  tag: "text-code-accent",
  attribute: "text-code-key",
  string: "text-code-string",
} as const satisfies Record<MarkupKind, string | undefined>;

function Code({ code }: { code: string }) {
  return (
    <div className="flex overflow-x-auto p-4 font-mono text-xs leading-[1.125rem]">
      <span aria-hidden className="shrink-0 pr-4 text-right whitespace-pre opacity-50 select-none">
        {code
          .split("\n")
          .map((_, index) => String(index + 1))
          .join("\n")}
      </span>
      <pre className="min-w-0">
        <code>
          {highlightMarkup(code).map((token, index) => (
            <span key={index} className={COLORS[token.kind]}>
              {token.text}
            </span>
          ))}
        </code>
      </pre>
    </div>
  );
}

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
  const { copied, copy } = useCopy();

  return (
    <Tabs
      value={shown}
      onValueChange={(next) => {
        setShown(String(next));
      }}
      className="bg-code text-code-foreground border-code-border gap-0 overflow-hidden rounded-lg border"
    >
      <div className="border-code-border flex items-center justify-between border-b pr-2 pl-3">
        <TabsList variant="line" aria-label="Embed code" className="border-b-0">
          {snippets.map((snippet) => (
            <TabsTrigger
              key={snippet.name}
              value={snippet.name}
              className="text-code-foreground/70 hover:text-code-foreground group-data-[variant=line]/tabs-list:data-active:text-code-foreground text-xs"
            >
              {snippet.name}
            </TabsTrigger>
          ))}
        </TabsList>
        <button
          type="button"
          className="text-code-foreground/80 hover:text-code-foreground focus-visible:ring-ring/50 flex items-center gap-1.5 rounded-sm px-2 py-1 text-xs font-medium outline-none focus-visible:ring-2"
          onClick={() => {
            void copy(code);
          }}
        >
          {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
          {copied ? "Copied" : "Copy code"}
        </button>
      </div>
      <TabsContent value={shown}>
        <Code code={code} />
      </TabsContent>
    </Tabs>
  );
}
