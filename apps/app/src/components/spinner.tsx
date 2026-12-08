import { LoaderCircle } from "lucide-react";

import { cn } from "@vidcastx/ui/lib/utils";

/**
 * Loading spinner. `@vidcastx/ui`'s own Spinner does not type-check under the
 * app's strict config (it spreads svg props into a Hugeicons icon), and
 * vendored components are not edited, so the app draws its own.
 */
export function Spinner({ className }: { className?: string }) {
  return <LoaderCircle role="status" aria-label="Loading" className={cn("size-4 animate-spin", className)} />;
}
