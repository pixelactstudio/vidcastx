/** The page an invited person opens to accept: `/accept-invitation/:id` on the web app. */
export function invitationLink(appUrl: string, invitationId: string): string {
  return `${appUrl.replace(/\/+$/, "")}/accept-invitation/${encodeURIComponent(invitationId)}`;
}

/** Better Auth keeps an expired invitation's status `pending`; only its expiry tells. */
export function isInvitationExpired(expiresAt: Date | string, now: Date = new Date()): boolean {
  return new Date(expiresAt).getTime() <= now.getTime();
}

/** How long a live invitation has left: `in 5 days`, or `today` on its last day. */
export function expiresIn(expiresAt: Date | string, now: number): string {
  const days = Math.floor((new Date(expiresAt).getTime() - now) / 86_400_000);
  if (days < 1) return "today";
  return days === 1 ? "in 1 day" : `in ${String(days)} days`;
}

/** The folders an invitation is limited to; null when the whole library. */
export function invitedFolderIds(invitation: object): string[] | null {
  if (!("folderIds" in invitation) || typeof invitation.folderIds !== "string") return null;
  return invitation.folderIds.split(",").filter(Boolean);
}
