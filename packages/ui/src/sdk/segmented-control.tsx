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
  size?: "sm" | "default";
  className?: string;
}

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
      className={cn("bg-muted/50 relative isolate inline-flex items-center gap-0.5 border p-0.5", className)}
    >
      <SegmentedControlIndicator className="bg-background ring-foreground/10 absolute top-(--segmented-control-indicator-top) left-(--segmented-control-indicator-left) -z-10 h-(--segmented-control-indicator-height) w-(--segmented-control-indicator-width) shadow-xs ring-1 transition-[left,top,width,height] duration-200 not-data-visible:hidden data-[activation-direction=none]:transition-none" />
      {options.map((option) => (
        <SegmentedControlItem
          key={option.value}
          value={option.value}
          aria-label={option.ariaLabel}
          title={option.ariaLabel}
          className={cn(
            "text-muted-foreground hover:text-foreground data-checked:text-foreground focus-visible:ring-ring/50 inline-flex items-center justify-center gap-1.5 px-2.5 font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-1 [&_svg]:size-3.5 [&_svg]:shrink-0",
            size === "sm" ? "h-6 text-[11px]" : "h-7 text-xs",
          )}
        >
          {option.label}
        </SegmentedControlItem>
      ))}
    </SegmentedControlRoot>
  );
}
