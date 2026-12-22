import { Loading01 } from "@untitledui/icons";

import { cn } from "@vidcastx/ui/lib/utils";

function Spinner({ className, ...props }: React.ComponentProps<typeof Loading01>) {
  return (
    <Loading01
      role="status"
      aria-label="Loading"
      aria-hidden={false}
      className={cn("size-4 animate-spin motion-reduce:animate-none", className)}
      {...props}
    />
  );
}

export { Spinner };
