import { cn } from "@vidcastx/ui/lib/utils";

/** A grey bar in the place of content, never wider than its column. */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn("bg-muted max-w-full animate-pulse rounded-xs motion-reduce:animate-none", className)}
      {...props}
    />
  );
}

export { Skeleton };
