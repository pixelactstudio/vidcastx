import { Skeleton } from "@vidcastx/ui/components/skeleton";

/** While a page loads: grey bars where its head and content will be. */
export function PagePending() {
  return (
    <div role="status" aria-label="Loading" className="flex w-full flex-col gap-8">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <div className="flex flex-col gap-4">
        <Skeleton className="h-5 w-32" />
        {[0, 1, 2, 3].map((row) => (
          <Skeleton key={row} className="h-14 w-full" />
        ))}
      </div>
    </div>
  );
}
