import { createRouter as createTanStackRouter } from "@tanstack/react-router";

import { PagePending } from "#app/components/page-pending";
import { RouteError } from "#app/components/route-error";
import { RouteNotFound } from "#app/components/route-not-found";
import { createQueryClient } from "#app/integrations/tanstack-query/query-client";
import { routeTree } from "#app/routeTree.gen";

/** One router per request on the server, with its own QueryClient; one for the session in the browser. */
export function getRouter() {
  const router = createTanStackRouter({
    routeTree,
    context: { queryClient: createQueryClient() },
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
