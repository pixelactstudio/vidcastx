import { createFileRoute } from "@tanstack/react-router";

import { SettingsIndexPage } from "#app/features/settings";

export const Route = createFileRoute("/_authenticated/_app/settings/")({
  head: () => ({ meta: [{ title: "Settings · Vidcastx" }] }),
  component: SettingsIndexPage,
});
