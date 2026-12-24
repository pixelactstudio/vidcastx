import { createFileRoute, notFound } from "@tanstack/react-router";
import { z } from "zod";

import { AdminPage } from "#app/features/admin";
import { getOrganizationContext } from "#app/features/organizations";
import { InstanceShell } from "#app/features/shell";
import { pageHead } from "#app/lib/page-title";

const AdminSearchSchema = z.object({
  section: z.enum(["accounts", "organizations", "domains"]).optional().catch(undefined),
});

/**
 * The instance administrator's area (DATA-20), outside the app shell so it works without an
 * organization. Anyone not in INSTANCE_ADMIN_EMAILS gets a 404; the API refuses them too.
 */
export const Route = createFileRoute("/_authenticated/admin")({
  validateSearch: AdminSearchSchema,
  beforeLoad: async () => {
    const { instanceAdmin } = await getOrganizationContext();
    if (!instanceAdmin) throw notFound();
  },
  head: () => pageHead("Instance administration"),
  component: AdminRoute,
});

function AdminRoute() {
  const { session } = Route.useRouteContext();
  const section = Route.useSearch().section ?? "accounts";
  return (
    <InstanceShell
      user={{ name: session.user.name, email: session.user.email, image: session.user.image ?? null }}
      section={section}
    >
      <AdminPage section={section} />
    </InstanceShell>
  );
}
