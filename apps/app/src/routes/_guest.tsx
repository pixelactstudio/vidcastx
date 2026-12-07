import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { getSession } from "#app/lib/auth.functions";

/** Layout for signed-out screens: signed-in visitors are sent to the library. */
export const Route = createFileRoute("/_guest")({
  beforeLoad: async () => {
    const session = await getSession();
    if (session) throw redirect({ to: "/library" });
  },
  component: Outlet,
});
