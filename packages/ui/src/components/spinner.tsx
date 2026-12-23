import { cn } from "@vidcastx/ui/lib/utils";

/** Something is on its way: a ring in the text's colour, a quarter of it solid. */
function Spinner({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      role="status"
      aria-label="Loading"
      className={cn(
        "border-t-current inline-block size-4 shrink-0 animate-spin rounded-full border-2 border-current/30 motion-reduce:animate-none",
        className,
      )}
      {...props}
    />
  );
}

export { Spinner };
