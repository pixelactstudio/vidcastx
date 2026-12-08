import { createRouter as createTanStackRouter } from "@tanstack/react-router";

import { PagePending } from "#app/components/page-pending";
import { RouteError } from "#app/components/route-error";
import { RouteNotFound } from "#app/components/route-not-found";
import { getContext } from "#app/integrations/tanstack-query/root-provider";
import { routeTree } from "#app/routeTree.gen";

export function getRouter() {
  const router = createTanStackRouter({
    routeTree,
    context: getContext(),
    scrollRestoration: true,
    defaultPreload: "intent",
    defaultPreloadDelay: 50,
    defaultPendingComponent: PagePending,
    defaultErrorComponent: RouteError,
    defaultNotFoundComponent: RouteNotFound,
  });

  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
