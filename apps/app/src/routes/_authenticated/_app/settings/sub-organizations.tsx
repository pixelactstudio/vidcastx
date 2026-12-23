import { createFileRoute } from "@tanstack/react-router";

import { SubOrganizationsPage } from "#app/features/organizations";
import { SettingsLayout } from "#app/features/shell";

export const Route = createFileRoute("/_authenticated/_app/settings/sub-organizations")({
  head: () => ({ meta: [{ title: "Child organizations · Vidcastx" }] }),
  component: SubOrganizationsPageRoute,
});

function SubOrganizationsPageRoute() {
  return (
    <SettingsLayout>
      <SubOrganizationsPage />
    </SettingsLayout>
  );
}
