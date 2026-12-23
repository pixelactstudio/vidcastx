import { createFileRoute } from "@tanstack/react-router";

import { OrganizationSettingsPage } from "#app/features/settings";
import { pageHead } from "#app/lib/page-title";

export const Route = createFileRoute("/_authenticated/_app/settings/organization")({
  head: () => pageHead("Organization settings"),
  component: OrganizationSettingsRoute,
});

function OrganizationSettingsRoute() {
  const { session } = Route.useRouteContext();
  return <OrganizationSettingsPage twoFactorEnabled={session.user.twoFactorEnabled === true} />;
}
