import { createFileRoute } from "@tanstack/react-router";

import { OrganizationSettingsPage } from "#app/features/settings";

export const Route = createFileRoute("/_authenticated/_app/settings/organization")({
  head: () => ({ meta: [{ title: "Organization settings · Vidcastx" }] }),
  component: OrganizationSettingsPage,
});
