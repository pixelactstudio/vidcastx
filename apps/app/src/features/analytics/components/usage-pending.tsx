import { Skeleton } from "@vidcastx/ui/components/skeleton";

/** The Usage page while its numbers load, in the same places. */
export function UsagePending() {
  return (
    <div role="status" aria-label="Loading the usage" className="flex flex-col gap-6 md:gap-8">
      <div className="grid grid-cols-2 gap-2 md:gap-3 lg:grid-cols-4 xl:gap-6">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-30 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-64 w-full rounded-xl" />
      <div className="flex flex-col gap-3">
        {Array.from({ length: 6 }, (_, index) => (
          <Skeleton key={index} className="h-10 w-full" />
        ))}
      </div>
    </div>
  );
}
