import type { ReactNode } from "react";
import { XClose } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Spinner } from "@vidcastx/ui/components/spinner";

interface BulkBarProps {
  count: number;
  pending?: boolean;
  onClear: () => void;
  /** `outline` buttons; a destructive one is `destructive-outline`. */
  children: ReactNode;
}

/** The bar that floats at the foot of the page while things are selected. */
export function BulkBar({ count, pending = false, onClear, children }: BulkBarProps) {
  if (count === 0) return null;
  return (
    <>
      {/* Room under the last line, which the floating bar would otherwise cover. */}
      <div aria-hidden className="h-14 shrink-0" />
      <div
        role="toolbar"
        aria-label="Selected videos"
        className="bg-raised border-border-raised fixed bottom-[calc(var(--save-bar-height,0px)+1.5rem)] left-1/2 z-30 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 overflow-x-auto rounded-xl border py-2 pr-2 pl-4 shadow-xl md:left-[calc(50%+2rem)] lg:left-[calc(50%+8rem)]"
      >
        <span aria-live="polite" className="text-sm font-medium whitespace-nowrap tabular-nums">
          {count} selected
        </span>
        <span aria-hidden className="bg-border h-5 w-px shrink-0" />
        {pending ? <Spinner className="size-4 shrink-0" /> : null}
        <div className="flex items-center gap-2">{children}</div>
        <Button variant="ghost" size="icon-sm" aria-label="Clear selection" onClick={onClear}>
          <XClose />
        </Button>
      </div>
    </>
  );
}
