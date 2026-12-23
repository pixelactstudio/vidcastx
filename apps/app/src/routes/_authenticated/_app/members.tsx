import { createFileRoute } from "@tanstack/react-router";

import { MembersPage } from "#app/features/members";
import { SettingsLayout } from "#app/features/shell";
import { getAuthConfig } from "#app/lib/auth.functions";

export const Route = createFileRoute("/_authenticated/_app/members")({
  loader: () => getAuthConfig(),
  head: () => ({ meta: [{ title: "Members · Vidcastx" }] }),
  component: MembersRoute,
});

function MembersRoute() {
  const { session } = Route.useRouteContext();
  const { emailDelivery } = Route.useLoaderData();
  return (
    <SettingsLayout>
      <MembersPage currentUserId={session.user.id} emailDelivery={emailDelivery} />
    </SettingsLayout>
  );
}
