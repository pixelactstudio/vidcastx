import { createFileRoute } from "@tanstack/react-router";

import { SettingsIndexPage } from "#app/features/settings";
import { pageHead } from "#app/lib/page-title";

export const Route = createFileRoute("/_authenticated/_app/settings/")({
  head: () => pageHead("Settings"),
  component: SettingsIndexPage,
});
