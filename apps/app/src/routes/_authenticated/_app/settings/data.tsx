import { createFileRoute } from "@tanstack/react-router";

import { DataSettingsPage } from "#app/features/settings";

export const Route = createFileRoute("/_authenticated/_app/settings/data")({
  head: () => ({ meta: [{ title: "Data · Vidcastx" }] }),
  component: DataSettingsPageRoute,
});

function DataSettingsPageRoute() {
  return <DataSettingsPage />;
}
