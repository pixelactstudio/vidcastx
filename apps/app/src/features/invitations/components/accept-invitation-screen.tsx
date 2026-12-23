import { useQuery } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import { Mail01, SlashCircle01, UserX01 } from "@untitledui/icons";
import { toast } from "sonner";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Spinner } from "@vidcastx/ui/components/spinner";

import { LocalDate } from "#app/components/local-date";
import { AUTH_LINK, AuthLayout, signOut } from "#app/features/auth";
import { useAcceptInvitation, useDeclineInvitation } from "#app/features/invitations/api/invitation-mutations";
import { invitationQueryOptions } from "#app/features/invitations/api/invitation-queries";
import { describeInvitationError, invitationPath } from "#app/features/invitations/utils/invitation-path";
import { ApiError } from "#app/lib/api-error";
import { initialsOf } from "#app/lib/initials";

interface AcceptInvitationScreenProps {
  invitationId: string;
  /** Whether this browser has a session. Signed-out visitors are sent to sign in or sign up first. */
  signedIn: boolean;
  /** The address of that session. */
  email?: string | undefined;
}

export function AcceptInvitationScreen({ invitationId, signedIn, email }: AcceptInvitationScreenProps) {
  if (!signedIn) return <SignInFirst invitationId={invitationId} />;
  return <InvitationDetails invitationId={invitationId} email={email} />;
}

function SignInFirst({ invitationId }: { invitationId: string }) {
  const redirect = invitationPath(invitationId);
  return (
    <AuthLayout
      boxed
      icon={Mail01}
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

/** Who is signed in, and the way out when it is the wrong account. */
function SignedInAs({ email }: { email: string | undefined }) {
  const switchAccount = useSwitchAccount();
  if (!email) return null;
  return (
    <>
      Signed in as {email}.{" "}
      <button
        type="button"
        className={AUTH_LINK}
        onClick={() => {
          void switchAccount();
        }}
      >
        Switch account
      </button>
    </>
  );
}

function useSwitchAccount() {
  const router = useRouter();
  return async () => {
    const result = await signOut();
    if (!result.ok) {
      toast.error(result.message, { duration: Infinity });
      return;
    }
    await router.invalidate();
  };
}

function InvitationDetails({ invitationId, email }: { invitationId: string; email: string | undefined }) {
  const router = useRouter();
  const invitation = useQuery(invitationQueryOptions(invitationId));
  const accept = useAcceptInvitation();
  const decline = useDeclineInvitation();
  const busy = accept.isPending || decline.isPending;

  async function goToLibrary() {
    await router.invalidate();
    router.history.push("/home");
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
      <AuthLayout boxed title="Loading your invitation" description="Checking the invitation…">
        <div className="flex justify-center py-2">
          <Spinner className="size-5" />
        </div>
      </AuthLayout>
    );
  }

  if (invitation.isError) return <InvitationProblem error={invitation.error} email={email} />;

  const { organizationName, inviterEmail, role, expiresAt } = invitation.data;
  return (
    <AuthLayout
      boxed
      media={
        <span
          aria-hidden
          className="bg-primary-solid flex size-14 items-center justify-center rounded-xl text-lg font-semibold text-white"
        >
          {initialsOf(organizationName)}
        </span>
      }
      title={`Join ${organizationName}`}
      description={`${inviterEmail} invited you to the ${organizationName} video library.`}
      footer={<SignedInAs email={email} />}
    >
      <dl className="divide-y rounded-lg border text-sm">
        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
          <dt className="text-muted-foreground">Role</dt>
          <dd>
            <Badge className="capitalize">{role}</Badge>
          </dd>
        </div>
        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
          <dt className="text-muted-foreground">Expires</dt>
          <dd className="text-foreground font-medium">
            <LocalDate value={expiresAt} />
          </dd>
        </div>
      </dl>
      <div className="grid grid-cols-2 gap-3">
        <Button variant="outline" disabled={busy} onClick={declineInvitation}>
          {decline.isPending ? "Declining..." : "Decline"}
        </Button>
        <Button
          disabled={busy}
          onClick={() => {
            acceptInvitation(organizationName);
          }}
        >
          {accept.isPending ? "Joining..." : "Accept invitation"}
        </Button>
      </div>
    </AuthLayout>
  );
}

function InvitationProblem({ error, email }: { error: Error; email: string | undefined }) {
  const switchAccount = useSwitchAccount();
  const text = describeInvitationError(error instanceof ApiError ? error.status : undefined);

  return (
    <AuthLayout
      boxed
      icon={text.signOutHelps ? UserX01 : SlashCircle01}
      tone="warning"
      title={text.title}
      description={text.description}
      footer={text.signOutHelps ? null : <SignedInAs email={email} />}
    >
      <div className="flex flex-wrap gap-3 *:flex-1">
        <Button variant="outline" render={<Link to="/library" />}>
          Go to your library
        </Button>
        {text.signOutHelps ? (
          <Button
            onClick={() => {
              void switchAccount();
            }}
          >
            Sign in as someone else
          </Button>
        ) : null}
      </div>
    </AuthLayout>
  );
}
