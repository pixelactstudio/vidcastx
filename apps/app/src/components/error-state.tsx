import type { ReactNode } from "react";
import { RefreshCw, TriangleAlert } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@vidcastx/ui/components/empty";

import { errorMessage } from "#app/lib/api-error";

interface ErrorStateProps {
  title?: string;
  error: unknown;
  onRetry?: () => void;
  /** Another way on than asking again. */
  action?: ReactNode;
}

/** A failed load, with the reason and an optional retry. */
export function ErrorState({ title = "Something went wrong", error, onRetry, action }: ErrorStateProps) {
  return (
    <Empty className="bg-card rounded-xl border border-solid py-12 shadow-xs">
      <EmptyHeader>
        <EmptyMedia
          variant="icon"
          className="bg-utility-rose-50 text-destructive ring-utility-rose-50/60 rounded-full border-0 shadow-none ring-8"
        >
          <TriangleAlert />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{errorMessage(error, "Unexpected error")}</EmptyDescription>
      </EmptyHeader>
      {action ? <EmptyContent>{action}</EmptyContent> : null}
      {onRetry ? (
        <EmptyContent>
          <Button variant="outline" onClick={onRetry}>
            <RefreshCw />
            Try again
          </Button>
        </EmptyContent>
      ) : null}
    </Empty>
  );
}
