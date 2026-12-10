import { z } from "zod";

/**
 * A security notice reports a change that already happened, so failing to
 * queue it is logged and never fails or undoes the change.
 */
export async function sendNotice(label: string, notice: Promise<void>): Promise<void> {
  await notice.catch((error: unknown) => {
    console.error(`[auth] Could not send the ${label} notice`, error);
  });
}

const ChangePasswordBody = z.object({ revokeOtherSessions: z.boolean().optional() });

/** Whether a `/change-password` request also signed out the user's other sessions. */
export function signedOutOtherSessions(body: unknown): boolean {
  const parsed = ChangePasswordBody.safeParse(body);
  return parsed.success && parsed.data.revokeOtherSessions === true;
}

const VerifyEmailQuery = z.object({ token: z.string() });
const EmailChangeClaims = z.object({ email: z.string(), updateTo: z.string() });

/** The claims of the email change link's token. `/verify-email` has already checked its signature. */
function emailChangeClaims(query: unknown): z.infer<typeof EmailChangeClaims> | null {
  const token = VerifyEmailQuery.safeParse(query);
  if (!token.success) return null;
  const payload = token.data.token.split(".")[1];
  if (payload === undefined) return null;
  const claims = EmailChangeClaims.safeParse(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")));
  return claims.success ? claims.data : null;
}

export interface EmailChangeRequest {
  /** The auth route that made the update. */
  path: string | undefined;
  /** The route's query: `/verify-email` carries the change link's token. */
  query: unknown;
  /** The signed-in user who asked, on `/change-email`. */
  sessionUser: { id: string; email: string } | null;
}

/**
 * The address an update moved the account away from, or null when it did not
 * change the address. `/change-email` changes it at once for an account that
 * needs no verification (the old address is the signed-in user's); otherwise
 * the link sent to the new address changes it (`/verify-email`, whose token
 * names the old address).
 */
export function previousEmail(updated: { id: string; email: string }, request: EmailChangeRequest): string | null {
  const now = updated.email.toLowerCase();
  if (request.path === "/change-email") {
    const before = request.sessionUser;
    return before?.id === updated.id && before.email.toLowerCase() !== now ? before.email : null;
  }
  if (request.path === "/verify-email") {
    const claims = emailChangeClaims(request.query);
    return claims?.updateTo.toLowerCase() === now && claims.email.toLowerCase() !== now ? claims.email : null;
  }
  return null;
}
