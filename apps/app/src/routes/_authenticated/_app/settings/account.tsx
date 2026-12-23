import { createFileRoute } from "@tanstack/react-router";

import { AccountSettingsPage } from "#app/features/settings";
import { getAuthConfig } from "#app/lib/auth.functions";
import { pageHead } from "#app/lib/page-title";

export const Route = createFileRoute("/_authenticated/_app/settings/account")({
  loader: () => getAuthConfig(),
  head: () => pageHead("Account settings"),
  component: AccountSettingsRoute,
});

function AccountSettingsRoute() {
  const { session } = Route.useRouteContext();
  const { providers } = Route.useLoaderData();
  return (
    <AccountSettingsPage
      user={{
        id: session.user.id,
        name: session.user.name,
        email: session.user.email,
        emailVerified: session.user.emailVerified,
        twoFactorEnabled: session.user.twoFactorEnabled === true,
        image: session.user.image,
      }}
      currentSessionId={session.session.id}
      socialProviders={providers}
    />
  );
}
