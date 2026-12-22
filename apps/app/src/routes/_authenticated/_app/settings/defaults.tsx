import { createFileRoute } from "@tanstack/react-router";

import { OrganizationDefaultsPage } from "#app/features/settings";

export const Route = createFileRoute("/_authenticated/_app/settings/defaults")({
  head: () => ({ meta: [{ title: "Defaults · Vidcastx" }] }),
  component: OrganizationDefaultsPageRoute,
});

function OrganizationDefaultsPageRoute() {
  return <OrganizationDefaultsPage />;
}
