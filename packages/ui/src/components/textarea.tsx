import * as React from "react";

import { cn } from "@vidcastx/ui/lib/utils";

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "border-input bg-background text-foreground placeholder:text-placeholder shadow-xs focus-visible:border-ring focus-visible:ring-ring/20 disabled:bg-muted disabled:text-muted-foreground aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 flex field-sizing-content min-h-20 w-full rounded-md border px-3 py-2.5 text-sm transition-[color,box-shadow,border-color] outline-none focus-visible:ring-4 disabled:cursor-not-allowed aria-invalid:ring-4",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
