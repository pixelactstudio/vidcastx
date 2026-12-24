import { createFileRoute } from "@tanstack/react-router";

import { AiSettingsPage } from "#app/features/settings";
import { pageHead } from "#app/lib/page-title";

export const Route = createFileRoute("/_authenticated/_app/settings/ai")({
  head: () => pageHead("AI"),
  component: AiSettingsPageRoute,
});

function AiSettingsPageRoute() {
  return <AiSettingsPage />;
}
