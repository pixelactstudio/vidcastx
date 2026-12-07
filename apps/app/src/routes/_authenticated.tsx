import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { getSession } from "#app/lib/auth.functions";

/** Everything below needs a signed-in user; others go to sign-in and come back afterwards. */
export const Route = createFileRoute("/_authenticated")({
  beforeLoad: async ({ location }) => {
    const session = await getSession();
    if (!session) throw redirect({ to: "/sign-in", search: { redirect: location.href } });
    return { session };
  },
  component: Outlet,
});
