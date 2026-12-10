import { createFileRoute } from "@tanstack/react-router";

import { ReportsPage } from "#app/features/abuse-reports";

export const Route = createFileRoute("/_authenticated/_app/reports")({
  head: () => ({ meta: [{ title: "Reports · Vidcastx" }] }),
  component: ReportsPage,
});
