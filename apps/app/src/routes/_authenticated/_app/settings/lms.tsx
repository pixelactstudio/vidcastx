import { createFileRoute } from "@tanstack/react-router";

import { LtiPlatformsPage } from "#app/features/settings";
import { pageHead } from "#app/lib/page-title";

export const Route = createFileRoute("/_authenticated/_app/settings/lms")({
  head: () => pageHead("Learning platforms"),
  component: LtiPlatformsPageRoute,
});

function LtiPlatformsPageRoute() {
  return <LtiPlatformsPage />;
}
