import { createFileRoute } from "@tanstack/react-router";

import { OrganizationDefaultsPage } from "#app/features/settings";
import { pageHead } from "#app/lib/page-title";

export const Route = createFileRoute("/_authenticated/_app/settings/defaults")({
  head: () => pageHead("Defaults"),
  component: OrganizationDefaultsPageRoute,
});

function OrganizationDefaultsPageRoute() {
  return <OrganizationDefaultsPage />;
}
