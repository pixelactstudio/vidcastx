import * as React from "react";

import { fieldSurface } from "@vidcastx/ui/components/input";
import { cn } from "@vidcastx/ui/lib/utils";

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(fieldSurface, "flex field-sizing-content min-h-27.5 resize-y px-2.75 py-2.75 text-sm", className)}
      {...props}
    />
  );
}

export { Textarea };
