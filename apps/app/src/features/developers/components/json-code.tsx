import type { ReactNode } from "react";

import { cn } from "@vidcastx/ui/lib/utils";

import type { JsonToken } from "#app/features/developers/utils/json-tokens";

const COLOURS: Record<JsonToken["kind"], string | undefined> = {
  key: "text-code-key",
  string: "text-code-string",
  literal: "text-code-accent",
  plain: undefined,
};

/** A dark block for JSON and other machine text. */
export function JsonCode({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <pre
      className={cn(
        "bg-code text-code-foreground border-code-border overflow-auto rounded-lg border p-4 font-mono text-xs leading-relaxed break-all whitespace-pre-wrap",
        className,
      )}
    >
      {children}
    </pre>
  );
}

export function JsonTokens({ tokens }: { tokens: readonly JsonToken[] }) {
  return tokens.map((token, index) => (
    <span key={index} className={COLOURS[token.kind]}>
      {token.text}
    </span>
  ));
}
