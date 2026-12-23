import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { cn } from "@vidcastx/ui/lib/utils";

/** Four figure tiles while their numbers load: a label, a figure and a note in each. */
export function TilesPending({ className }: { className: string }) {
  return (
    <div aria-hidden className={cn("grid grid-cols-2 xl:grid-cols-4", className)}>
      {Array.from({ length: 4 }, (_, index) => (
        <div key={index} className="border-border flex flex-col gap-3 rounded-xl border p-5">
          <Skeleton className="h-2.5 w-22 max-w-full" />
          <Skeleton className="h-5 w-30 max-w-full" />
          <Skeleton className="h-2.5 w-35 max-w-full" />
        </div>
      ))}
    </div>
  );
}

/** A card while what it charts loads: its frame and a title. */
export function CardPending({ className }: { className: string }) {
  return (
    <div aria-hidden className={cn("border-border flex flex-col gap-3 rounded-xl border p-5", className)}>
      <Skeleton className="h-2.5 w-22" />
      <Skeleton className="h-5 w-30" />
    </div>
  );
}
