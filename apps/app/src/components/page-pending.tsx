import { use } from "react";

import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { cn } from "@vidcastx/ui/lib/utils";

import { InAppShellContext } from "#app/lib/in-app-shell";

const CARDS = [0, 1, 2, 3, 4, 5, 6, 7];

/** While a page loads: grey bars where its head and its content will be. */
export function PagePending() {
  const inShell = use(InAppShellContext);
  return (
    <div role="status" aria-label="Loading" className={cn("flex w-full flex-col gap-8", !inShell && "p-6")}>
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-3">
          <Skeleton className="h-6 w-50" />
          <Skeleton className="h-3 w-80" />
        </div>
        <Skeleton className="mt-1.5 h-9 w-28 rounded-md" />
      </div>
      <div className="grid grid-cols-1 gap-x-4 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {CARDS.map((card) => (
          <div key={card} className="flex flex-col gap-3">
            <Skeleton className="aspect-video w-full rounded-md" />
            <div className="flex flex-col gap-2">
              <Skeleton className="h-3 w-35" />
              <Skeleton className="h-2.5 w-22" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
