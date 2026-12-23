import { Button } from "@vidcastx/ui/components/button";

import { Notice } from "#app/components/notice";
import { errorMessage } from "#app/lib/api-error";

/** A part of a settings page that could not be loaded; the rest of the page stays. */
export function LoadError({
  title,
  error,
  note,
  onRetry,
}: {
  title: string;
  error: unknown;
  /** What is still safe, e.g. "You stay signed in." */
  note?: string;
  onRetry: () => void;
}) {
  return (
    <Notice
      kind="error"
      title={title}
      action={
        <Button size="xs" variant="outline" onClick={onRetry}>
          Try again
        </Button>
      }
    >
      {errorMessage(error, "The server did not answer.")} {note}
    </Notice>
  );
}
