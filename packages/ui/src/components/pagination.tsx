import type { ReactNode } from "react";

import { Button } from "@vidcastx/ui/components/button";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { cn } from "@vidcastx/ui/lib/utils";

/** The foot of a list whose total is known: "1–20 of 214 videos", the page size, Previous and Next. */
function Pagination({
  summary,
  pageSize,
  onPrevious,
  onNext,
  className,
}: {
  summary: ReactNode;
  pageSize?: { value: number; options: readonly number[]; onChange: (value: number) => void };
  /** Without a handler the button is disabled. */
  onPrevious?: () => void;
  onNext?: () => void;
  className?: string;
}) {
  return (
    <nav aria-label="Pages" data-slot="pagination" className={cn("flex flex-wrap items-center gap-3", className)}>
      <p aria-live="polite" className="text-muted-foreground mr-auto text-sm tabular-nums">
        {summary}
      </p>
      <div className="flex items-center gap-2">
        {pageSize ? (
          <NativeSelect
            aria-label="Rows on a page"
            className="max-md:hidden"
            value={pageSize.value}
            onChange={(event) => {
              pageSize.onChange(Number(event.target.value));
            }}
          >
            {pageSize.options.map((option) => (
              <NativeSelectOption key={option} value={option}>
                {option} per page
              </NativeSelectOption>
            ))}
          </NativeSelect>
        ) : null}
        <Button variant="outline" disabled={!onPrevious} onClick={onPrevious}>
          Previous
        </Button>
        <Button variant="outline" disabled={!onNext} onClick={onNext}>
          Next
        </Button>
      </div>
    </nav>
  );
}

/** The foot of a list that grows: how much is shown, and "Load more". */
function LoadMore({
  summary,
  onLoadMore,
  pending = false,
  className,
}: {
  summary: ReactNode;
  /** Without a handler everything is shown and there is no button. */
  onLoadMore?: () => void;
  pending?: boolean;
  className?: string;
}) {
  return (
    <div data-slot="load-more" className={cn("flex flex-wrap items-center justify-center gap-4", className)}>
      <p aria-live="polite" className="text-muted-foreground text-sm tabular-nums">
        {summary}
      </p>
      {onLoadMore ? (
        <Button variant="outline" disabled={pending} onClick={onLoadMore}>
          {pending ? "Loading…" : "Load more"}
        </Button>
      ) : null}
    </div>
  );
}

export { Pagination, LoadMore };
