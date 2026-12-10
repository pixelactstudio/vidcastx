import { createFileRoute } from "@tanstack/react-router";

import { MembersPage } from "#app/features/members";

export const Route = createFileRoute("/_authenticated/_app/members")({
  head: () => ({ meta: [{ title: "Members · Vidcastx" }] }),
  component: MembersRoute,
});

function MembersRoute() {
  const { session } = Route.useRouteContext();
  return <MembersPage currentUserId={session.user.id} />;
}
