import { createFileRoute, useLocation } from "@tanstack/react-router";
import { z } from "zod";

import { DATA_TABS, DataSettingsPage } from "#app/features/settings";
import { pageHead } from "#app/lib/page-title";

const DataSearchSchema = z.object({
  tab: z.enum(DATA_TABS).optional().catch(undefined),
});

export const Route = createFileRoute("/_authenticated/_app/settings/data")({
  validateSearch: DataSearchSchema,
  head: () => pageHead("Data"),
  component: DataRoute,
});

function DataRoute() {
  const { tab } = Route.useSearch();
  const navigate = Route.useNavigate();
  // The export emails link to `#discovery`.
  const hash = useLocation({ select: (location) => location.hash });
  return (
    <DataSettingsPage
      tab={tab ?? (hash === "discovery" ? "discovery" : "exports")}
      onTabChange={(next) => {
        void navigate({ search: { tab: next }, replace: true });
      }}
    />
  );
}
