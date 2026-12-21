import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { ActiveOrgProvider, BlockedOrganizationScreen, getOrganizationContext } from "#app/features/organizations";
import { AppShell } from "#app/features/shell";
import { preloadCache } from "#app/lib/preload-cache";

/**
 * The signed-in app: needs an active organization the user can open (their own, or a child of one they
 * run), and wraps screens in the sidebar shell. An organization that requires two-factor sign-in, or one
 * the administrator suspended, shows why instead.
 */
export const Route = createFileRoute("/_authenticated/_app")({
  beforeLoad: async ({ context, cause }) => {
    const { session } = context;
    const orgId = session.session.activeOrganizationId;
    if (!session.user.hasOrganization || !orgId) throw redirect({ to: "/create-organization" });

    const organization = await preloadCache.get(`organization:${orgId}`, cause, () => getOrganizationContext());
    const active = organization.organizations.find((entry) => entry.id === orgId);
    const blocked =
      organization.blocked === "two_factor_required" || organization.blocked === "org_suspended"
        ? organization.blocked
        : null;
    if (!active || (organization.blocked !== null && blocked === null)) throw redirect({ to: "/create-organization" });

    return {
      activeOrg: {
        id: active.id,
        name: active.name,
        role: organization.role ?? active.role,
        organizations: organization.organizations,
        viaParent: active.viaParent,
        folderLimited: organization.folderLimited,
        instanceAdmin: organization.instanceAdmin,
      },
      blocked,
    };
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
