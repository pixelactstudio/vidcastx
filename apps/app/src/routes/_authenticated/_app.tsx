import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { ActiveOrgProvider, getOrganizationContext } from "#app/features/organizations";
import { AppShell } from "#app/features/shell";
import { preloadCache } from "#app/lib/preload-cache";

/** The signed-in app: needs an active organization, and wraps screens in the sidebar shell. */
export const Route = createFileRoute("/_authenticated/_app")({
  beforeLoad: async ({ context, cause }) => {
    const { session } = context;
    const orgId = session.session.activeOrganizationId;
    if (!session.user.hasOrganization || !orgId) throw redirect({ to: "/create-organization" });

    const { organizations, role } = await preloadCache.get(`organization:${orgId}`, cause, () =>
      getOrganizationContext(),
    );
    const active = organizations.find((organization) => organization.id === orgId);
    if (!active) throw redirect({ to: "/create-organization" });
    return { activeOrg: { id: active.id, name: active.name, role, organizations } };
  },
  component: AppRoute,
});

function AppRoute() {
  const { session, activeOrg } = Route.useRouteContext();
  return (
    <ActiveOrgProvider value={activeOrg}>
      <AppShell user={{ name: session.user.name, email: session.user.email }}>
        <Outlet />
      </AppShell>
    </ActiveOrgProvider>
  );
}
