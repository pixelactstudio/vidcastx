import { useQuery } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import { AlertTriangle, Mail01, Mail02, SlashCircle01 } from "@untitledui/icons";
import { toast } from "sonner";

import { Button, buttonVariants } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Spinner } from "@vidcastx/ui/components/spinner";
import { cn } from "@vidcastx/ui/lib/utils";

import { LocalDate } from "#app/components/local-date";
import { SignedOutPage } from "#app/components/signed-out-page";
import { SignedInAs, useSignOut } from "#app/features/auth";
import { useAcceptInvitation, useDeclineInvitation } from "#app/features/invitations/api/invitation-mutations";
import { invitationQueryOptions } from "#app/features/invitations/api/invitation-queries";
import { describeInvitationError, invitationPath } from "#app/features/invitations/utils/invitation-path";
import { ApiError, isRefusal } from "#app/lib/api-error";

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
    <SignedOutPage
      icon={Mail01}
      title="You have been invited"
      description="Sign in, or create an account, with the email address the invitation was sent to. You will come straight back here to accept it."
    >
      <div className="flex flex-col gap-3">
        <Link to="/sign-in" search={{ redirect }} className={cn(buttonVariants({ size: "lg" }))}>
          Sign in
        </Link>
        <Link to="/sign-up" search={{ redirect }} className={cn(buttonVariants({ variant: "outline", size: "lg" }))}>
          Create an account
        </Link>
      </div>
    </SignedOutPage>
  );
}

/** Grey bars where the organization, the sentence and the two buttons will be. */
function LoadingInvitation() {
  return (
    <SignedOutPage>
      <div role="status" aria-label="Loading your invitation" className="flex flex-col gap-5">
        <Skeleton className="size-12 rounded-md" />
        <div className="flex flex-col gap-3">
          <Skeleton className="h-5 w-60" />
          <Skeleton className="h-3 w-80" />
        </div>
        <div className="flex flex-col gap-3">
          <Skeleton className="h-11 rounded-md" />
          <Skeleton className="h-11 rounded-md" />
        </div>
      </div>
    </SignedOutPage>
  );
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

  if (invitation.isPending) return <LoadingInvitation />;

  if (invitation.isError && (invitation.isLoadingError || isRefusal(invitation.error))) {
    return (
      <InvitationProblem
        error={invitation.error}
        email={email}
        onRetry={() => {
          void invitation.refetch();
        }}
      />
    );
  }

  const { organizationName, inviterEmail, role, expiresAt } = invitation.data;
  return (
    <SignedOutPage
      media={
        <span
          aria-hidden
          className="bg-primary-solid flex size-12 items-center justify-center rounded-md text-base font-semibold text-white uppercase"
        >
          {organizationName.trim().charAt(0)}
        </span>
      }
      title={`Join ${organizationName}`}
      description={`${inviterEmail} invited you to join as ${/^[aeiou]/.test(role) ? "an" : "a"} ${role}.`}
      foot={email ? <SignedInAs email={email} stay /> : null}
    >
      <div className="flex flex-col gap-3">
        <Button
          size="lg"
          disabled={busy}
          aria-busy={accept.isPending}
          className={cn(accept.isPending && "disabled:bg-primary-hover disabled:opacity-100")}
          onClick={() => {
            acceptInvitation(organizationName);
          }}
        >
          {accept.isPending ? <Spinner /> : null}
          {accept.isPending ? "Joining..." : "Accept invitation"}
        </Button>
        <Button variant="outline" size="lg" disabled={busy} onClick={declineInvitation}>
          {decline.isPending ? "Declining..." : "Decline"}
        </Button>
        <p className="text-muted-foreground text-center text-xs">
          This invitation expires on <LocalDate value={expiresAt} />.
        </p>
      </div>
    </SignedOutPage>
  );
}

function InvitationProblem({
  error,
  email,
  onRetry,
}: {
  error: Error;
  email: string | undefined;
  onRetry: () => void;
}) {
  const leave = useSignOut();
  const text = describeInvitationError(error instanceof ApiError ? error.status : undefined);
  const icon = text.signOutHelps ? Mail02 : text.canRetry ? AlertTriangle : SlashCircle01;

  return (
    <SignedOutPage
      icon={icon}
      title={text.title}
      description={text.description}
      foot={email && !text.signOutHelps ? <SignedInAs email={email} stay /> : null}
    >
      <div className="flex flex-col gap-3">
        {text.signOutHelps ? (
          <Button
            size="lg"
            onClick={() => {
              void leave({ stay: true });
            }}
          >
            Sign out and use another account
          </Button>
        ) : null}
        {text.canRetry ? (
          <Button size="lg" onClick={onRetry}>
            Try again
          </Button>
        ) : null}
        <Link to="/library" className={cn(buttonVariants({ variant: "outline", size: "lg" }))}>
          Go to your library
        </Link>
      </div>
    </SignedOutPage>
  );
}
