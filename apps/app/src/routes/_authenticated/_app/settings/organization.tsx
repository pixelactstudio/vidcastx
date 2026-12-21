import { createFileRoute } from "@tanstack/react-router";

import { OrganizationSettingsPage } from "#app/features/settings";
import { SettingsLayout } from "#app/features/shell";

export const Route = createFileRoute("/_authenticated/_app/settings/organization")({
  head: () => ({ meta: [{ title: "Organization settings · Vidcastx" }] }),
  component: OrganizationSettingsRoute,
});

function OrganizationSettingsRoute() {
  const { session } = Route.useRouteContext();
  return (
    <SettingsLayout>
      <OrganizationSettingsPage user={session.user} twoFactorEnabled={session.user.twoFactorEnabled === true} />
    </SettingsLayout>
  );
}
