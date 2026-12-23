import type { ErrorComponentProps } from "@tanstack/react-router";
import { use } from "react";
import { useRouter } from "@tanstack/react-router";
import { AlertCircle } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";

import { ErrorState } from "#app/components/error-state";
import { SignedOutPage } from "#app/components/signed-out-page";
import { errorMessage } from "#app/lib/api-error";
import { InAppShellContext } from "#app/lib/in-app-shell";

/** Default error boundary for routes. */
export function RouteError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  const inShell = use(InAppShellContext);
  const retry = () => {
    reset();
    void router.invalidate();
  };

  if (!inShell) {
    return (
      <SignedOutPage
        icon={AlertCircle}
        title="Something went wrong"
        description={errorMessage(error, "Unexpected error")}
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
      <ErrorState error={error} onRetry={retry} />
    </div>
  );
}
