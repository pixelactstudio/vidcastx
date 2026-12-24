import { createFileRoute } from "@tanstack/react-router";

import { env } from "#app/env";
import { AcceptInvitationScreen } from "#app/features/invitations";
import { getSession } from "#app/lib/auth.functions";

/**
 * Where invitation emails lead. Public on purpose: visitors without a session
 * are asked to sign in or sign up (and sent back here) instead of bounced.
 */
export const Route = createFileRoute("/accept-invitation/$invitationId")({
  beforeLoad: async () => ({ session: await getSession() }),
  head: () => ({ meta: [{ title: `Invitation · ${env.VITE_PRODUCT_NAME}` }] }),
  component: AcceptInvitationRoute,
});

function AcceptInvitationRoute() {
  const { invitationId } = Route.useParams();
  const { session } = Route.useRouteContext();
  return <AcceptInvitationScreen invitationId={invitationId} signedIn={session !== null} email={session?.user.email} />;
}
