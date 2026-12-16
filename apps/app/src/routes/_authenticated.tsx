import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { getSession } from "#app/lib/auth.functions";
import { preloadCache } from "#app/lib/preload-cache";

/** Everything below needs a signed-in user; others go to sign-in and come back afterwards. */
export const Route = createFileRoute("/_authenticated")({
  beforeLoad: async ({ location, cause }) => {
    const session = await preloadCache.get("session", cause, () => getSession());
    if (!session) throw redirect({ to: "/sign-in", search: { redirect: location.href } });
    return { session };
  },
  component: Outlet,
});
