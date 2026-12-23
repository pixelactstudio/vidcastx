import type { CSSProperties, ReactNode } from "react";

import { cn } from "@vidcastx/ui/lib/utils";

import { CopyButton } from "#app/components/copy-button";

/** Facts as a label column and values, e.g. the side column of a detail page. */
export function FactList({
  children,
  labelWidth = 112,
  lines = false,
  className,
}: {
  children: ReactNode;
  /** In pixels. */
  labelWidth?: number;
  /** A hairline between the facts, with more room around each. */
  lines?: boolean;
  className?: string;
}) {
  return (
    // Custom properties are not part of CSSProperties.
    <dl
      className={cn(
        "flex flex-col",
        lines ? "[&>div]:border-border [&>div]:border-b [&>div]:py-3 [&>div:last-child]:border-b-0" : "gap-3",
        className,
      )}
      style={{ "--fact-label": `${String(labelWidth)}px` } as CSSProperties}
    >
      {children}
    </dl>
  );
}

/** One fact of a `FactList`. */
export function Fact({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-baseline gap-3">
      <dt className="text-muted-foreground w-(--fact-label) shrink-0 text-sm">{label}</dt>
      <dd className="text-foreground min-w-0 flex-1 text-sm wrap-anywhere">{children}</dd>
    </div>
  );
}

/** A machine value among facts: an ID or key in mono with a copy button. */
export function FactId({ value, label }: { value: string; label: string }) {
  return (
    // The copy button is taller than the line; the negative margin keeps the row as high as the others.
    <span className="-my-1 flex items-center gap-1">
      <code className="truncate font-mono text-sm">{value}</code>
      <CopyButton value={value} label={label} iconOnly />
    </span>
  );
}

/** A label at the left, a value at the right, a hairline under: a `dt`/`dd` pair inside a `dl`. */
export function DetailRow({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="border-border flex items-baseline justify-between gap-4 border-b py-2.5 last:border-b-0">
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd className="text-foreground min-w-0 text-right text-sm wrap-anywhere">{children}</dd>
    </div>
  );
}
