import { Link } from "@tanstack/react-router";
import { Compass01 } from "@untitledui/icons";

import { buttonVariants } from "@vidcastx/ui/components/button";

import { EmptyState } from "#app/components/empty-state";

export function RouteNotFound() {
  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <EmptyState icon={Compass01} title="Page not found" description="That page does not exist or was moved.">
        <Link to="/" className={buttonVariants({ variant: "outline" })}>
          Go home
        </Link>
      </EmptyState>
    </div>
  );
}
