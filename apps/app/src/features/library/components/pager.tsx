import type { ReactNode } from "react";
import { ArrowLeft, ArrowRight } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { cn } from "@vidcastx/ui/lib/utils";

import { pageRangeLabel } from "#app/features/library/utils/library-view";

interface PagerProps {
  page: number;
  limit: number;
  total: number;
  onPageChange: (page: number) => void;
  /** Before the buttons: the page size. */
  children?: ReactNode;
  className?: string;
}

/** Which rows are on screen, and the way to the others. */
export function Pager({ page, limit, total, onPageChange, children, className }: PagerProps) {
  const last = Math.max(1, Math.ceil(total / limit));
  return (
    <nav aria-label="Pages" className={cn("flex flex-wrap items-center justify-between gap-3 px-4 py-3", className)}>
      <span className="text-muted-foreground text-sm tabular-nums">Showing {pageRangeLabel(page, limit, total)}</span>
      <div className="flex items-center gap-3">
        {children}
        <Button
          variant="outline"
          disabled={page <= 1}
          onClick={() => {
            onPageChange(page - 1);
          }}
        >
          <ArrowLeft />
          Previous
        </Button>
        <Button
          variant="outline"
          disabled={page >= last}
          onClick={() => {
            onPageChange(page + 1);
          }}
        >
          Next
          <ArrowRight />
        </Button>
      </div>
    </nav>
  );
}
