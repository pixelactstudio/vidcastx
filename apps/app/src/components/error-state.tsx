import type { ReactNode } from "react";
import { AlertCircle } from "@untitledui/icons";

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
  /** Words in place of the error's own. */
  description?: string;
  /** Another way on than asking again. */
  action?: ReactNode;
}

/** A failed load, with the reason and an optional retry. */
export function ErrorState({ title = "Something went wrong", error, description, onRetry, action }: ErrorStateProps) {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon" className="text-destructive">
          <AlertCircle />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description ?? errorMessage(error, "Unexpected error")}</EmptyDescription>
      </EmptyHeader>
      {action || onRetry ? (
        <EmptyContent>
          {action}
          {onRetry ? (
            <Button variant="outline" onClick={onRetry}>
              Try again
            </Button>
          ) : null}
        </EmptyContent>
      ) : null}
    </Empty>
  );
}
