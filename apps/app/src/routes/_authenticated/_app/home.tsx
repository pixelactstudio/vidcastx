import { createFileRoute } from "@tanstack/react-router";

import { HomePage } from "#app/features/home";
import { pageHead } from "#app/lib/page-title";

export const Route = createFileRoute("/_authenticated/_app/home")({
  head: () => pageHead("Home"),
  component: HomeRoute,
});

function HomeRoute() {
  const { session } = Route.useRouteContext();
  return <HomePage userName={session.user.name} />;
}
