import { cn } from "@vidcastx/ui/lib/utils";

import { env } from "#app/env";

/**
 * The mark (a ring and a dot, like a record button, on an orange squircle, as in `public/favicon.svg`) and the
 * server's product name.
 */
export function BrandMark({ className, iconOnly = false }: { className?: string; iconOnly?: boolean }) {
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-2", className)}>
      <svg viewBox="0 0 40 40" className="size-6 shrink-0" aria-hidden>
        <path
          fill="#ff4d00"
          d="M20 0C27.4768 0 31.2154 0 34 1.60742C35.8242 2.66064 37.3394 4.17577 38.3926 6C40.0002 8.7846 40 12.5232 40 20C40 27.4768 40.0002 31.2154 38.3926 34C37.3394 35.8242 35.8242 37.3394 34 38.3926C31.2154 40.0002 27.4768 40 20 40C12.5232 40 8.7846 40.0002 6 38.3926C4.17577 37.3394 2.66064 35.8242 1.60742 34C0 31.2154 0 27.4768 0 20C0 12.5232 0 8.7846 1.60742 6C2.66064 4.17577 4.17577 2.66064 6 1.60742C8.7846 0 12.5232 0 20 0Z"
        />
        <circle cx="22" cy="20" r="16" fill="#fff" />
        <circle cx="26" cy="20" r="10" fill="#ff4d00" />
      </svg>
      {iconOnly ? (
        <span className="sr-only">{env.VITE_PRODUCT_NAME}</span>
      ) : (
        <span className="text-foreground truncate text-base font-semibold">{env.VITE_PRODUCT_NAME}</span>
      )}
    </span>
  );
}
