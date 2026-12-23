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
        // On a phone it is the whole foot of the screen, with the way out first.
        className="bg-raised border-border-raised fixed bottom-[var(--save-bar-height,0px)] z-30 flex items-center gap-3 overflow-x-auto border-t py-2 pr-2 pl-4 shadow-xl max-md:inset-x-0 max-md:pl-2 md:bottom-[calc(var(--save-bar-height,0px)+1.5rem)] md:left-[calc(50%+2rem)] md:max-w-[calc(100vw-2rem)] md:-translate-x-1/2 md:rounded-xl md:border lg:left-[calc(50%+8rem)]"
      >
        <span aria-live="polite" className="text-sm font-medium whitespace-nowrap tabular-nums">
          {count} selected
        </span>
        <span aria-hidden className="bg-border h-5 w-px shrink-0 max-md:hidden" />
        {pending ? <Spinner className="size-4 shrink-0" /> : null}
        <div className="flex items-center gap-2 max-md:ml-auto">{children}</div>
        <Button
          variant="ghost"
          size="icon-sm"
          className="max-md:order-first"
          aria-label="Clear selection"
          onClick={onClear}
        >
          <XClose />
        </Button>
      </div>
    </>
  );
}
