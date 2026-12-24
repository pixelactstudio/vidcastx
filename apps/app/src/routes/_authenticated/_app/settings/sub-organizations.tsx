import { createFileRoute } from "@tanstack/react-router";

import { SubOrganizationsPage } from "#app/features/organizations";
import { pageHead } from "#app/lib/page-title";

export const Route = createFileRoute("/_authenticated/_app/settings/sub-organizations")({
  head: () => pageHead("Child organizations"),
  component: SubOrganizationsPageRoute,
});

function SubOrganizationsPageRoute() {
  return <SubOrganizationsPage />;
}
