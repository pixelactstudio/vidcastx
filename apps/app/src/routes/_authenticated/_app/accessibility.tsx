import { createFileRoute } from "@tanstack/react-router";

import { AccessibilityPage } from "#app/features/accessibility";

export const Route = createFileRoute("/_authenticated/_app/accessibility")({
  head: () => ({ meta: [{ title: "Accessibility · Vidcastx" }] }),
  component: AccessibilityPage,
});
