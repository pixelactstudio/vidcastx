import { createFileRoute } from "@tanstack/react-router";

import { AccountSettingsPage } from "#app/features/settings";
import { getSocialProviders } from "#app/lib/auth.functions";

export const Route = createFileRoute("/_authenticated/_app/settings/account")({
  loader: () => getSocialProviders(),
  head: () => ({ meta: [{ title: "Account settings · VidcastX" }] }),
  component: AccountSettingsRoute,
});

function AccountSettingsRoute() {
  const { session } = Route.useRouteContext();
  const providers = Route.useLoaderData();
  return (
    <AccountSettingsPage
      user={{ id: session.user.id, name: session.user.name, email: session.user.email }}
      currentSessionId={session.session.id}
      socialProviders={providers}
    />
  );
}
