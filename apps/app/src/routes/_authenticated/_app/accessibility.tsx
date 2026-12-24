import { createFileRoute } from "@tanstack/react-router";

import { AccessibilityPage } from "#app/features/accessibility";
import { pageHead } from "#app/lib/page-title";

export const Route = createFileRoute("/_authenticated/_app/accessibility")({
  head: () => pageHead("Accessibility"),
  component: AccessibilityPage,
});
