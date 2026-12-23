"use client";

import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox";
import { Check, Minus } from "@untitledui/icons";

import { cn } from "@vidcastx/ui/lib/utils";

/** `size="md"` is the 20px box on video cards. `indeterminate` draws the dash. */
function Checkbox({ className, size = "default", ...props }: CheckboxPrimitive.Root.Props & { size?: "default" | "md" }) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      data-size={size}
      className={cn(
        "group/checkbox peer border-control bg-background aria-invalid:border-invalid data-checked:border-primary data-checked:bg-primary data-indeterminate:border-primary data-indeterminate:bg-primary focus-visible:ring-ring focus-visible:ring-offset-background text-primary-foreground relative flex size-4 shrink-0 items-center justify-center rounded-xs border transition-colors outline-none group-has-disabled/field:opacity-50 after:absolute after:-inset-x-3 after:-inset-y-2 focus-visible:ring-2 focus-visible:ring-offset-2 data-disabled:cursor-not-allowed data-disabled:opacity-50 data-[size=md]:size-5 data-[size=md]:rounded-sm",
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="grid place-content-center text-current transition-none [&>svg]:size-3 group-data-[size=md]/checkbox:[&>svg]:size-3.5"
      >
        {props.indeterminate ? <Minus strokeWidth={3} /> : <Check strokeWidth={3} />}
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

export { Checkbox };
