import { createFileRoute } from "@tanstack/react-router";

import { LtiPlatformsPage } from "#app/features/settings";

export const Route = createFileRoute("/_authenticated/_app/settings/lms")({
  head: () => ({ meta: [{ title: "Learning platforms · Vidcastx" }] }),
  component: LtiPlatformsPageRoute,
});

function LtiPlatformsPageRoute() {
  return <LtiPlatformsPage />;
}
