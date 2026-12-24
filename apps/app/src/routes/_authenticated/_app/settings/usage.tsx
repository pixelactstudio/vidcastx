import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { USAGE_PERIODS, UsagePage } from "#app/features/analytics";
import { pageHead } from "#app/lib/page-title";

const UsageSearchSchema = z.object({
  period: z.enum(USAGE_PERIODS).optional().catch(undefined),
  page: z.number().int().min(2).optional().catch(undefined),
  size: z
    .union([z.literal(50), z.literal(100)])
    .optional()
    .catch(undefined),
});

export const Route = createFileRoute("/_authenticated/_app/settings/usage")({
  validateSearch: UsageSearchSchema,
  head: () => pageHead("Usage"),
  component: UsageRoute,
});

function UsageRoute() {
  const { period, page, size } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <UsagePage
      search={{ period: period ?? "this-month", page: page ?? 1, size: size ?? 20 }}
      onSearchChange={(next) => {
        void navigate({
          search: {
            period: next.period,
            page: next.page > 1 ? next.page : undefined,
            size: next.size === 50 || next.size === 100 ? next.size : undefined,
          },
          replace: true,
        });
      }}
    />
  );
}
