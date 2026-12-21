import { createFileRoute } from "@tanstack/react-router";

import { OrganizationDefaultsPage } from "#app/features/settings";
import { SettingsLayout } from "#app/features/shell";

export const Route = createFileRoute("/_authenticated/_app/settings/defaults")({
  head: () => ({ meta: [{ title: "Defaults · Vidcastx" }] }),
  component: OrganizationDefaultsPageRoute,
});

function OrganizationDefaultsPageRoute() {
  return (
    <SettingsLayout>
      <OrganizationDefaultsPage />
    </SettingsLayout>
  );
}
