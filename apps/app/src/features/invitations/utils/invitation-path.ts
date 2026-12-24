/** The page an invitation email links to. */
export function invitationPath(invitationId: string): string {
  return `/accept-invitation/${encodeURIComponent(invitationId)}`;
}

export interface InvitationErrorText {
  title: string;
  description: string;
  /** Whether signing in as someone else could fix it. */
  signOutHelps: boolean;
  /** Whether asking again could fix it. */
  canRetry: boolean;
}

/** What to tell the person when the invitation cannot be loaded, by the server's HTTP status. */
export function describeInvitationError(status: number | undefined): InvitationErrorText {
  if (status === 403) {
    return {
      title: "This invitation is for another email address",
      description: "Sign in with the address the invitation was sent to, or ask for a new invitation.",
      signOutHelps: true,
      canRetry: false,
    };
  }
  if (status === 400 || status === 404) {
    return {
      title: "This invitation is no longer valid",
      description: "It may have expired, been cancelled or already been used. Ask for a new invitation.",
      signOutHelps: false,
      canRetry: false,
    };
  }
  return {
    title: "Could not load the invitation",
    description: "Try again in a moment.",
    signOutHelps: false,
    canRetry: true,
  };
}
