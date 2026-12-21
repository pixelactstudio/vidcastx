import { createFileRoute } from "@tanstack/react-router";

import { SystemStatusPage } from "#app/features/settings";
import { SettingsLayout } from "#app/features/shell";

export const Route = createFileRoute("/_authenticated/_app/settings/system")({
  head: () => ({ meta: [{ title: "System · Vidcastx" }] }),
  component: SystemStatusPageRoute,
});

function SystemStatusPageRoute() {
  return (
    <SettingsLayout>
      <SystemStatusPage />
    </SettingsLayout>
  );
}
