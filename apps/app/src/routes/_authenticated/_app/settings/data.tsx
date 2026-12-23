import { createFileRoute } from "@tanstack/react-router";

import { DataSettingsPage } from "#app/features/settings";
import { SettingsLayout } from "#app/features/shell";

export const Route = createFileRoute("/_authenticated/_app/settings/data")({
  head: () => ({ meta: [{ title: "Data · Vidcastx" }] }),
  component: DataSettingsPageRoute,
});

function DataSettingsPageRoute() {
  return (
    <SettingsLayout>
      <DataSettingsPage />
    </SettingsLayout>
  );
}
