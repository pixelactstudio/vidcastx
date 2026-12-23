import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { cn } from "@vidcastx/ui/lib/utils";

const FIELDS_PER_SECTION = [3, 4];
const ASIDE_WIDTHS = ["w-16", "w-34", "w-14", "w-8", "w-30", "w-20", "w-16", "w-34", "w-30", "w-18"];

/** The shape of the Defaults form while the settings load. */
export function DefaultsSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="flex gap-8">
      <div className="flex max-w-226 min-w-0 flex-1 flex-col">
        {FIELDS_PER_SECTION.map((fields) => (
          <div
            key={fields}
            className="border-border flex flex-col gap-5 border-b py-8 first:pt-0 last:border-b-0 xl:flex-row xl:gap-16"
          >
            <div className="flex flex-col gap-3 xl:w-70 xl:shrink-0">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-3 w-48" />
              <Skeleton className="h-3 w-40" />
            </div>
            <div className="flex w-full max-w-140 flex-col gap-5">
              {Array.from({ length: fields }, (_, index) => (
                <div key={index} className="flex flex-col gap-2">
                  <Skeleton className="h-3 w-20" />
                  <Skeleton className="h-9 w-full" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="flex w-46 flex-col gap-5 max-xl:hidden">
        {ASIDE_WIDTHS.map((width, index) => (
          <Skeleton key={index} className={cn("h-3", width)} />
        ))}
      </div>
    </div>
  );
}
