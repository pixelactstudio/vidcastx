import { cn } from "@vidcastx/ui/lib/utils";

/** The VidcastX mark: a play glyph in a square, with the name beside it unless `iconOnly`. */
export function BrandMark({ className, iconOnly = false }: { className?: string; iconOnly?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <span className="bg-primary text-primary-foreground flex size-6 shrink-0 items-center justify-center" aria-hidden>
        <svg viewBox="0 0 16 16" className="size-3" fill="currentColor">
          <path d="M4 2.5v11a.5.5 0 0 0 .77.42l8.5-5.5a.5.5 0 0 0 0-.84l-8.5-5.5A.5.5 0 0 0 4 2.5Z" />
        </svg>
      </span>
      {iconOnly ? (
        <span className="sr-only">VidcastX</span>
      ) : (
        <span className="text-sm font-semibold tracking-tight">VidcastX</span>
      )}
    </span>
  );
}
