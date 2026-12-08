import { createFileRoute } from "@tanstack/react-router";

import { CreateOrganizationScreen, listOrganizations } from "#app/features/organizations";

export const Route = createFileRoute("/_authenticated/create-organization")({
  head: () => ({ meta: [{ title: "Organization · VidcastX" }] }),
  loader: () => listOrganizations(),
  component: CreateOrganizationRoute,
});

function CreateOrganizationRoute() {
  const organizations = Route.useLoaderData();
  const { session } = Route.useRouteContext();
  const canGoBack = session.user.hasOrganization && Boolean(session.session.activeOrganizationId);
  return <CreateOrganizationScreen organizations={organizations} canGoBack={canGoBack} />;
}
