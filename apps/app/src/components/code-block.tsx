import type { ReactNode } from "react";

import { cn } from "@vidcastx/ui/lib/utils";

import { CopyButton } from "#app/components/copy-button";

interface CodeBlockProps {
  /** What the code is, e.g. "HTML" or "Private key"; or tabs, when there is a choice. */
  header: ReactNode;
  /** What the copy button copies. */
  code: string;
  /** The code as it shows, e.g. highlighted; the plain `code` by default. */
  children?: ReactNode;
  className?: string;
}

/** Code with its name and a copy button above it. */
export function CodeBlock({ header, code, children, className }: CodeBlockProps) {
  return (
    <div className={cn("bg-code text-code-foreground border-code-border min-w-0 rounded-xl border", className)}>
      <div className="border-code-border flex h-10 items-center justify-between gap-2 border-b pr-2 pl-4">
        <div className="text-muted-foreground min-w-0 text-xs font-medium">{header}</div>
        <CopyButton value={code} label="Copy code" iconOnly />
      </div>
      <div className="max-h-96 overflow-auto p-4 font-mono text-sm">
        {children ?? <pre className="break-all whitespace-pre-wrap">{code}</pre>}
      </div>
    </div>
  );
}
