import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { ActiveOrgProvider, BlockedOrganizationScreen, loadActiveOrg } from "#app/features/organizations";
import { AppShell } from "#app/features/shell";

/**
 * The signed-in app: needs an active organization the user can open (their own, or a child of one they
 * run), and wraps screens in the sidebar shell. An organization that requires two-factor sign-in, or one
 * the administrator suspended, shows why instead.
 */
export const Route = createFileRoute("/_authenticated/_app")({
  beforeLoad: async ({ context, cause }) => {
    const organization = await loadActiveOrg(context.session, cause);
    if (!organization) throw redirect({ to: "/create-organization" });
    return organization;
  },
  component: AppRoute,
});

function AppRoute() {
  const { session, activeOrg, blocked } = Route.useRouteContext();
  if (blocked) {
    return (
      <BlockedOrganizationScreen
        reason={blocked}
        organizationName={activeOrg.name}
        others={activeOrg.organizations.filter((organization) => organization.id !== activeOrg.id)}
      />
    );
  }
  return (
    <ActiveOrgProvider value={activeOrg}>
      <AppShell user={{ name: session.user.name, email: session.user.email, image: session.user.image ?? null }}>
        <Outlet />
      </AppShell>
    </ActiveOrgProvider>
  );
}
