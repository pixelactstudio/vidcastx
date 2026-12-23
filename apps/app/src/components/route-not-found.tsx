import { use } from "react";
import { Link } from "@tanstack/react-router";
import { Compass03 } from "@untitledui/icons";

import { buttonVariants } from "@vidcastx/ui/components/button";
import { cn } from "@vidcastx/ui/lib/utils";

import { EmptyState } from "#app/components/empty-state";
import { SignedOutPage } from "#app/components/signed-out-page";
import { InAppShellContext } from "#app/lib/in-app-shell";

const TITLE = "Page not found";
const DESCRIPTION = "That page does not exist or was moved.";

/** Inside the app a part of the page; anywhere else a page of its own. */
export function RouteNotFound() {
  const inShell = use(InAppShellContext);

  if (!inShell) {
    return (
      <SignedOutPage icon={Compass03} title={TITLE} description={DESCRIPTION}>
        <Link to="/" className={cn(buttonVariants({ size: "lg" }))}>
          Go home
        </Link>
      </SignedOutPage>
    );
  }

  return (
    // The wrapper keeps the box at its own height: it would otherwise fill the page.
    <div>
      <EmptyState icon={Compass03} title={<h1>{TITLE}</h1>} description={DESCRIPTION}>
        <Link to="/" className={cn(buttonVariants({ variant: "outline" }))}>
          Go home
        </Link>
      </EmptyState>
    </div>
  );
}
