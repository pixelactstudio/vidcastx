import type { ComponentProps } from "react";
import { AlertCircle } from "@untitledui/icons";

import { Input } from "@vidcastx/ui/components/input";
import { cn } from "@vidcastx/ui/lib/utils";

/** The kit's error mark, shown inside a field whose value is wrong. */
export function InvalidMark({ className }: { className?: string }) {
  return <AlertCircle aria-hidden className={cn("text-destructive size-4 shrink-0", className)} />;
}

/** `Input` with the mark inside while `aria-invalid`. Always wrapped, so typing never remounts the input. */
export function MarkedInput({
  className,
  wrapperClassName,
  ...props
}: ComponentProps<typeof Input> & { wrapperClassName?: string }) {
  const invalid = props["aria-invalid"] === true;
  return (
    <div className={cn("relative", wrapperClassName)}>
      <Input {...props} className={cn(invalid && "pr-10", className)} />
      {invalid ? <InvalidMark className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2" /> : null}
    </div>
  );
}
