import { createFileRoute } from "@tanstack/react-router";

import { ReportsPage } from "#app/features/abuse-reports";
import { pageHead } from "#app/lib/page-title";

export const Route = createFileRoute("/_authenticated/_app/reports")({
  head: () => pageHead("Reports"),
  component: ReportsPage,
});
