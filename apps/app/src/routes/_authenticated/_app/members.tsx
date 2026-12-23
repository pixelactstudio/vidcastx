import { createFileRoute } from "@tanstack/react-router";

import { MembersPage, MembersSearchSchema } from "#app/features/members";
import { getAuthConfig } from "#app/lib/auth.functions";
import { pageHead } from "#app/lib/page-title";

export const Route = createFileRoute("/_authenticated/_app/members")({
  validateSearch: MembersSearchSchema,
  loader: () => getAuthConfig(),
  head: () => pageHead("Members"),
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
