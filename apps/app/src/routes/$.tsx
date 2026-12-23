import { createFileRoute, notFound } from "@tanstack/react-router";

import { RouteNotFound } from "#app/components/route-not-found";
import { env } from "#app/env";
import { ActiveOrgProvider, loadActiveOrg } from "#app/features/organizations";
import { AppShell } from "#app/features/shell";
import { getSession } from "#app/lib/auth.functions";
import { preloadCache } from "#app/lib/preload-cache";

/**
 * Every address no other route answers. Someone working in an organization keeps the app around the message;
 * anyone else gets the page on its own.
 */
export const Route = createFileRoute("/$")({
  beforeLoad: async ({ cause }) => {
    try {
      const session = await preloadCache.get("session", cause, () => getSession());
      if (!session) return { shell: null };
      const organization = await loadActiveOrg(session, cause);
      if (!organization || organization.blocked) return { shell: null };
      const { name, email, image = null } = session.user;
      return { shell: { activeOrg: organization.activeOrg, user: { name, email, image } } };
    } catch (error) {
      // Saying that a page does not exist needs no API: without it, say so outside the app.
      console.error("not found: could not load the app around it", error);
      return { shell: null };
    }
  },
  // Thrown in the loader, so that the answer is a 404 and this route draws it.
  loader: () => {
    throw notFound();
  },
  head: () => ({ meta: [{ title: `Page not found · ${env.VITE_PRODUCT_NAME}` }] }),
  notFoundComponent: UnknownPage,
});

function UnknownPage() {
  const { shell } = Route.useRouteContext();
  if (!shell) return <RouteNotFound />;
  return (
    <ActiveOrgProvider value={shell.activeOrg}>
      <AppShell user={shell.user}>
        <RouteNotFound />
      </AppShell>
    </ActiveOrgProvider>
  );
}
