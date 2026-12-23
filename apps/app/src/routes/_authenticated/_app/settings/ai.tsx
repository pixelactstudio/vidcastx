import { createFileRoute } from "@tanstack/react-router";

import { AiSettingsPage } from "#app/features/settings";

export const Route = createFileRoute("/_authenticated/_app/settings/ai")({
  head: () => ({ meta: [{ title: "AI · Vidcastx" }] }),
  component: AiSettingsPageRoute,
});

function AiSettingsPageRoute() {
  return <AiSettingsPage />;
}
