import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { ANALYTICS_RANGES, AnalyticsPage } from "#app/features/analytics";

const AnalyticsSearchSchema = z.object({
  // The router reads `?range=28` as a number.
  range: z
    .union([z.string(), z.number()])
    .transform(String)
    .pipe(z.enum(ANALYTICS_RANGES))
    .optional()
    .catch(undefined),
});

export const Route = createFileRoute("/_authenticated/_app/analytics")({
  validateSearch: AnalyticsSearchSchema,
  head: () => ({ meta: [{ title: "Analytics · Vidcastx" }] }),
  component: AnalyticsRoute,
});

function AnalyticsRoute() {
  const { range } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <AnalyticsPage
      range={range ?? "28"}
      onRangeChange={(next) => {
        void navigate({ search: { range: next }, replace: true });
      }}
    />
  );
}
