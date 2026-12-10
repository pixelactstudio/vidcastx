import { createFileRoute } from "@tanstack/react-router";

import { TwoFactorSetupScreen } from "#app/features/settings";

/** Outside the app shell: reachable while an organization that requires two-factor blocks the app. */
export const Route = createFileRoute("/_authenticated/two-factor-setup")({
  head: () => ({ meta: [{ title: "Two-factor authentication · Vidcastx" }] }),
  component: TwoFactorSetupRoute,
});

function TwoFactorSetupRoute() {
  const { session } = Route.useRouteContext();
  return <TwoFactorSetupScreen userId={session.user.id} enabled={session.user.twoFactorEnabled === true} />;
}
