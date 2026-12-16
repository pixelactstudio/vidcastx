import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { ANALYTICS_WINDOWS, AnalyticsPage } from "#app/features/analytics";

const AnalyticsSearchSchema = z.object({
  days: z
    .union(ANALYTICS_WINDOWS.map((days) => z.literal(days)))
    .optional()
    .catch(undefined),
});

export const Route = createFileRoute("/_authenticated/_app/analytics")({
  validateSearch: AnalyticsSearchSchema,
  head: () => ({ meta: [{ title: "Analytics · Vidcastx" }] }),
  component: AnalyticsRoute,
});

function AnalyticsRoute() {
  const { days } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <AnalyticsPage
      days={days ?? 30}
      onDaysChange={(next) => {
        void navigate({ search: { days: next }, replace: true });
      }}
    />
  );
}
