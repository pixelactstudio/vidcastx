import * as React from "react";
import { Input as InputPrimitive } from "@base-ui/react/input";

import { cn } from "@vidcastx/ui/lib/utils";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        "border-input bg-background text-foreground placeholder:text-placeholder shadow-xs focus-visible:border-ring focus-visible:ring-ring/20 disabled:bg-muted disabled:text-muted-foreground aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 file:text-foreground h-9 w-full min-w-0 rounded-md border px-3 py-2 text-sm transition-[color,box-shadow,border-color] outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium focus-visible:ring-4 disabled:pointer-events-none disabled:cursor-not-allowed aria-invalid:ring-4",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
