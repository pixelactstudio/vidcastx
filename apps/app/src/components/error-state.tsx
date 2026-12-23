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

import { ApiError, errorMessage } from "#app/lib/api-error";

interface ErrorStateProps {
  title?: string;
  error: unknown;
  /** Said when the failure has no reason to show: the server broke or never answered. */
  description?: string;
  onRetry?: () => void;
  /** Another way on than asking again. */
  action?: ReactNode;
  /** What is still safe, e.g. "Your keys keep working." */
  note?: string;
}

/** A failed load, with the reason and an optional retry. */
export function ErrorState({
  title = "Something went wrong",
  error,
  description,
  onRetry,
  action,
  note,
}: ErrorStateProps) {
  const refused = error instanceof ApiError && error.status < 500;
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon" className="text-destructive">
          <AlertCircle />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>
          {description && !refused ? description : errorMessage(error, "Unexpected error")} {note}
        </EmptyDescription>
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
