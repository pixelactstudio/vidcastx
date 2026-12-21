import { cn } from "@vidcastx/ui/lib/utils";

/** The brand-colored arc that turns while something runs. Decorative: say what is running next to it. */
export function ProgressRing({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "border-player-progress inline-block size-3 shrink-0 rounded-full border-[1.5px] border-t-transparent motion-safe:animate-spin",
        className,
      )}
    />
  );
}
