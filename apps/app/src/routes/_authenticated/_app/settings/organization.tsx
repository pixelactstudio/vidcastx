import { createFileRoute } from "@tanstack/react-router";

import { OrganizationSettingsPage } from "#app/features/settings";

export const Route = createFileRoute("/_authenticated/_app/settings/organization")({
  head: () => ({ meta: [{ title: "Organization settings · Vidcastx" }] }),
  component: OrganizationSettingsRoute,
});

function OrganizationSettingsRoute() {
  const { session } = Route.useRouteContext();
  return <OrganizationSettingsPage user={session.user} twoFactorEnabled={session.user.twoFactorEnabled === true} />;
}
