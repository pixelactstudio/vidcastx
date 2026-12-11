import { createFileRoute, notFound } from "@tanstack/react-router";

import { AdminPage } from "#app/features/admin";
import { getOrganizationContext } from "#app/features/organizations";

/**
 * The instance administrator's area (DATA-20), outside the app shell so it works without an
 * organization. Anyone not in INSTANCE_ADMIN_EMAILS gets a 404; the API refuses them too.
 */
export const Route = createFileRoute("/_authenticated/admin")({
  beforeLoad: async () => {
    const { instanceAdmin } = await getOrganizationContext();
    if (!instanceAdmin) throw notFound();
  },
  head: () => ({ meta: [{ title: "Instance administration · Vidcastx" }] }),
  component: AdminPage,
});
