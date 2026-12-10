import { createFileRoute } from "@tanstack/react-router";

import { HomePage } from "#app/features/home";

export const Route = createFileRoute("/_authenticated/_app/home")({
  head: () => ({ meta: [{ title: "Home · VidcastX" }] }),
  component: HomeRoute,
});

function HomeRoute() {
  const { session } = Route.useRouteContext();
  return <HomePage userName={session.user.name} />;
}
