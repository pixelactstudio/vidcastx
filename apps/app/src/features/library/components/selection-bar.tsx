import type { ComponentProps, ReactNode } from "react";
import { X } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import { cn } from "@vidcastx/ui/lib/utils";

import { Spinner } from "#app/components/spinner";

/** Buttons on the dark bar: light text, a faint light hover in either theme. */
const BAR_BUTTON =
  "text-background hover:bg-background/15 hover:text-background aria-expanded:bg-background/15 aria-expanded:text-background dark:hover:bg-background/15";

export function SelectionBarButton({ className, ...props }: ComponentProps<typeof Button>) {
  return <Button variant="ghost" size="sm" className={cn(BAR_BUTTON, className)} {...props} />;
}

function SelectionBarDivider() {
  return <span aria-hidden className="bg-background/20 mx-1 h-4 w-px" />;
}

interface SelectionBarProps {
  count: number;
  pending: boolean;
  onClear: () => void;
  children: ReactNode;
}

/** The dark toolbar that floats at the bottom of the page while videos are selected. */
export function SelectionBar({ count, pending, onClear, children }: SelectionBarProps) {
  if (count === 0) return null;
  return (
    <div
      role="toolbar"
      aria-label="Selected videos"
      className="bg-foreground text-background fixed bottom-6 left-1/2 z-30 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-1 overflow-x-auto rounded-lg px-2 py-1.5 shadow-xl md:left-[calc(50%+var(--sidebar-width,0px)/2)]"
    >
      <span className="px-2 text-sm font-medium whitespace-nowrap tabular-nums">{count} selected</span>
      <SelectionBarDivider />
      {pending ? <Spinner className="text-background mx-2 size-3.5" /> : null}
      {children}
      <SelectionBarDivider />
      <Button variant="ghost" size="icon-sm" className={BAR_BUTTON} aria-label="Clear selection" onClick={onClear}>
        <X />
      </Button>
    </div>
  );
}
