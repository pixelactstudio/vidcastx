import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { PageCrumb } from "#app/lib/page-crumbs";
import { Breadcrumbs } from "#app/components/breadcrumbs";

const CRUMBS: readonly PageCrumb[] = [{ label: "Webhooks", to: "/developers/webhooks" }];
const ROWS = [0, 1, 2, 3, 4, 5];
const FACTS = [0, 1, 2, 3];

/**
 * While an endpoint or one of its deliveries loads: the way back, then grey bars where the head, the rows and the
 * facts beside them will be.
 */
export function WebhookPending() {
  return (
    <div className="flex w-full flex-col gap-3">
      <Breadcrumbs items={CRUMBS} />
      <div role="status" aria-label="Loading" className="flex flex-col gap-6">
        <Skeleton className="h-7 w-96 max-w-full" />
        <div className="flex flex-col gap-10 xl:flex-row xl:items-start xl:gap-12">
          <div className="border-border flex min-w-0 flex-col border-t xl:flex-1">
            {ROWS.map((row) => (
              <div key={row} className="border-border flex items-center gap-6 border-b py-4">
                <Skeleton className="h-3 w-2/5" />
                <Skeleton className="h-3 w-16" />
                <Skeleton className="ml-auto h-3 w-20" />
              </div>
            ))}
          </div>
          <div className="flex flex-col gap-4 xl:w-80 xl:shrink-0">
            {FACTS.map((fact) => (
              <Skeleton key={fact} className="h-3 w-2/3" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
