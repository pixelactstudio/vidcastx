import { createFileRoute } from "@tanstack/react-router";

import { MembersPage, MembersSearchSchema } from "#app/features/members";
import { getAuthConfig } from "#app/lib/auth.functions";

export const Route = createFileRoute("/_authenticated/_app/members")({
  validateSearch: MembersSearchSchema,
  loader: () => getAuthConfig(),
  head: () => ({ meta: [{ title: "Members · Vidcastx" }] }),
  component: MembersRoute,
});

function MembersRoute() {
  const { session } = Route.useRouteContext();
  const { emailDelivery } = Route.useLoaderData();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <MembersPage
      currentUserId={session.user.id}
      emailDelivery={emailDelivery}
      search={search}
      onSearchChange={(next) => {
        void navigate({ search: next, replace: true });
      }}
    />
  );
}
