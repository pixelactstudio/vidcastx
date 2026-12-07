import { useQuery } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import { toast } from "sonner";

import { Button } from "@vidcastx/ui/components/button";

import { Spinner } from "#app/components/spinner";
import { AuthLayout, signOut } from "#app/features/auth";
import { useAcceptInvitation, useDeclineInvitation } from "#app/features/invitations/api/invitation-mutations";
import { invitationQueryOptions } from "#app/features/invitations/api/invitation-queries";
import { describeInvitationError, invitationPath } from "#app/features/invitations/utils/invitation-path";
import { ApiError } from "#app/lib/api-error";

interface AcceptInvitationScreenProps {
  invitationId: string;
  /** Whether this browser has a session. Signed-out visitors are sent to sign in or sign up first. */
  signedIn: boolean;
}

export function AcceptInvitationScreen({ invitationId, signedIn }: AcceptInvitationScreenProps) {
  if (!signedIn) return <SignInFirst invitationId={invitationId} />;
  return <InvitationDetails invitationId={invitationId} />;
}

function SignInFirst({ invitationId }: { invitationId: string }) {
  const redirect = invitationPath(invitationId);
  return (
    <AuthLayout
      title="You have been invited"
      description="Sign in, or create an account, with the email address the invitation was sent to. You will come straight back here to accept it."
    >
      <Button render={<Link to="/sign-in" search={{ redirect }} />}>Sign in</Button>
      <Button variant="outline" render={<Link to="/sign-up" search={{ redirect }} />}>
        Create an account
      </Button>
    </AuthLayout>
  );
}

function InvitationDetails({ invitationId }: { invitationId: string }) {
  const router = useRouter();
  const invitation = useQuery(invitationQueryOptions(invitationId));
  const accept = useAcceptInvitation();
  const decline = useDeclineInvitation();
  const busy = accept.isPending || decline.isPending;

  async function goToLibrary() {
    await router.invalidate();
    router.history.push("/library");
  }

  function acceptInvitation(organizationName: string) {
    accept.mutate(invitationId, {
      onSuccess: () => {
        toast.success(`You joined ${organizationName}`);
        void goToLibrary();
      },
    });
  }

  function declineInvitation() {
    decline.mutate(invitationId, {
      onSuccess: () => {
        toast.success("Invitation declined");
        void goToLibrary();
      },
    });
  }

  if (invitation.isPending) {
    return (
      <AuthLayout title="Loading your invitation">
        <div className="flex justify-center py-2">
          <Spinner className="size-5" />
        </div>
      </AuthLayout>
    );
  }

  if (invitation.isError) return <InvitationProblem error={invitation.error} />;

  const { organizationName, inviterEmail, role } = invitation.data;
  return (
    <AuthLayout
      title={`Join ${organizationName}`}
      description={`${inviterEmail} invited you to ${organizationName} as ${role}.`}
    >
      <Button
        disabled={busy}
        onClick={() => {
          acceptInvitation(organizationName);
        }}
      >
        {accept.isPending ? "Joining..." : "Accept invitation"}
      </Button>
      <Button variant="outline" disabled={busy} onClick={declineInvitation}>
        {decline.isPending ? "Declining..." : "Decline"}
      </Button>
    </AuthLayout>
  );
}

function InvitationProblem({ error }: { error: Error }) {
  const router = useRouter();
  const text = describeInvitationError(error instanceof ApiError ? error.status : undefined);

  async function switchAccount() {
    const result = await signOut();
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    await router.invalidate();
  }

  return (
    <AuthLayout title={text.title} description={text.description}>
      {text.signOutHelps ? (
        <Button
          variant="outline"
          onClick={() => {
            void switchAccount();
          }}
        >
          Sign out and use another account
        </Button>
      ) : null}
      <Button variant="ghost" render={<Link to="/library" />}>
        Go to your library
      </Button>
    </AuthLayout>
  );
}
