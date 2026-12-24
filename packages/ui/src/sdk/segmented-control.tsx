import type { ReactNode } from "react";
import {
  SegmentedControl as SegmentedControlRoot,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";

import { cn } from "@vidcastx/ui/lib/utils";

export interface SegmentOption<T extends string> {
  value: T;
  label: ReactNode;
  /** The name for an option whose label is only an icon. */
  ariaLabel?: string;
}

interface SegmentedControlProps<T extends string> {
  value: T;
  onValueChange: (value: T) => void;
  options: readonly SegmentOption<T>[];
  "aria-label": string;
  /** `sm` sits in a menu or a card head; `view` is the grid and list switch. */
  size?: "default" | "sm" | "view";
  className?: string;
}

const SIZES = {
  default: { root: "p-1", item: "h-7 px-2.5" },
  sm: { root: "p-0.5", item: "h-7 px-2" },
  view: { root: "border-segment-track gap-0 border p-px", item: "size-8" },
} as const;

/** A compact row of options with one checked, its indicator sliding to the choice (UI SDK). */
export function SegmentedControl<T extends string>({
  value,
  onValueChange,
  options,
  size = "default",
  className,
  "aria-label": ariaLabel,
}: SegmentedControlProps<T>) {
  return (
    <SegmentedControlRoot<T>
      aria-label={ariaLabel}
      value={value}
      onValueChange={(next) => {
        if (next !== null) onValueChange(next);
      }}
      className={cn(
        "bg-segment-track relative isolate inline-flex items-center gap-0.5 rounded-md",
        SIZES[size].root,
        className,
      )}
    >
      <SegmentedControlIndicator className="bg-segment-thumb absolute top-(--segmented-control-indicator-top) left-(--segmented-control-indicator-left) -z-10 h-(--segmented-control-indicator-height) w-(--segmented-control-indicator-width) rounded-sm shadow-xs transition-[left,top,width,height] duration-200 not-data-visible:hidden data-[activation-direction=none]:transition-none motion-reduce:transition-none" />
      {options.map((option) => (
        <SegmentedControlItem
          key={option.value}
          value={option.value}
          aria-label={option.ariaLabel}
          title={option.ariaLabel}
          className={cn(
            "text-muted-foreground hover:text-foreground data-checked:text-foreground focus-visible:ring-ring inline-flex items-center justify-center gap-1.5 rounded-sm text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-2 pointer-coarse:min-h-10 [&_svg]:size-4 [&_svg]:shrink-0",
            SIZES[size].item,
          )}
        >
          {option.label}
        </SegmentedControlItem>
      ))}
    </SegmentedControlRoot>
  );
}
