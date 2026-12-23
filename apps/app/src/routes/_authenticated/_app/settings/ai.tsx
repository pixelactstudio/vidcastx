import { createFileRoute } from "@tanstack/react-router";

import { AiSettingsPage } from "#app/features/settings";
import { SettingsLayout } from "#app/features/shell";

export const Route = createFileRoute("/_authenticated/_app/settings/ai")({
  head: () => ({ meta: [{ title: "AI · Vidcastx" }] }),
  component: AiSettingsPageRoute,
});

function AiSettingsPageRoute() {
  return (
    <SettingsLayout>
      <AiSettingsPage />
    </SettingsLayout>
  );
}
