import { createFileRoute } from "@tanstack/react-router";

import { SystemStatusPage } from "#app/features/settings";
import { pageHead } from "#app/lib/page-title";

export const Route = createFileRoute("/_authenticated/_app/settings/system")({
  head: () => pageHead("System"),
  component: SystemStatusPageRoute,
});

function SystemStatusPageRoute() {
  return <SystemStatusPage />;
}
