import * as React from "react";
import { Input as InputPrimitive } from "@base-ui/react/input";

import { cn } from "@vidcastx/ui/lib/utils";

/** The look of every one-line and many-line field: 1px edge, 2px brand edge while typing, red when wrong. */
const fieldSurface =
  "border-input bg-background text-foreground placeholder:text-placeholder focus-visible:border-brand focus-visible:ring-brand aria-invalid:border-invalid aria-invalid:focus-visible:ring-invalid w-full min-w-0 rounded-md border shadow-xs transition-[color,box-shadow,border-color] outline-none read-only:bg-secondary focus-visible:ring-1 focus-visible:ring-inset disabled:pointer-events-none disabled:opacity-50";

/** `size="lg"` is the 44px field of the pages before sign-in. */
function Input({
  className,
  type,
  size = "default",
  ...props
}: Omit<React.ComponentProps<"input">, "size"> & { size?: "default" | "lg" }) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      data-size={size}
      className={cn(
        fieldSurface,
        "file:text-foreground h-9 px-2.75 text-sm file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium data-[size=lg]:h-11 data-[size=lg]:px-3.25 data-[size=lg]:text-base",
        className,
      )}
      {...props}
    />
  );
}

export { Input, fieldSurface };
