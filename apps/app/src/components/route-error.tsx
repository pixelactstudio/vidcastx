import type { ErrorComponentProps } from "@tanstack/react-router";
import { use } from "react";
import { useRouter } from "@tanstack/react-router";
import { AlertCircle } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";

import { ErrorState } from "#app/components/error-state";
import { SignedOutPage } from "#app/components/signed-out-page";
import { ApiError, failureReason } from "#app/lib/api-error";
import { InAppShellContext } from "#app/lib/in-app-shell";

/** Said when what broke is not an answer of the API, e.g. a fault in the page itself. */
const NOT_AN_ANSWER = "Try again, or reload the page.";

/** Default error boundary for routes. */
export function RouteError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  const inShell = use(InAppShellContext);
  const description = error instanceof ApiError ? undefined : NOT_AN_ANSWER;
  const retry = () => {
    reset();
    void router.invalidate();
  };

  if (!inShell) {
    return (
      <SignedOutPage
        icon={AlertCircle}
        title="Something went wrong"
        description={description ?? failureReason(error)}
      >
        <Button size="lg" onClick={retry}>
          Try again
        </Button>
      </SignedOutPage>
    );
  }

  return (
    // The wrapper keeps the box at its own height: it would otherwise fill the page.
    <div>
      <ErrorState error={error} description={description} onRetry={retry} />
    </div>
  );
}
