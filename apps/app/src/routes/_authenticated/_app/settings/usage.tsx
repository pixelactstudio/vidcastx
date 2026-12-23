import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { USAGE_PERIODS, UsagePage } from "#app/features/analytics";
import { SettingsLayout } from "#app/features/shell";

const UsageSearchSchema = z.object({
  period: z.enum(USAGE_PERIODS).optional().catch(undefined),
});

export const Route = createFileRoute("/_authenticated/_app/settings/usage")({
  validateSearch: UsageSearchSchema,
  head: () => ({ meta: [{ title: "Usage · Vidcastx" }] }),
  component: UsageRoute,
});

function UsageRoute() {
  const { period } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <SettingsLayout>
      <UsagePage
        period={period ?? "this-month"}
        onPeriodChange={(next) => {
          void navigate({ search: { period: next }, replace: true });
        }}
      />
    </SettingsLayout>
  );
}
