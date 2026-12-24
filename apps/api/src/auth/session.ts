import { env } from "@server/env";
import { Elysia } from "elysia";

import { isUserActive } from "./principal";
import { auth } from "./server";

/** A signed-in person, whether or not an organization is active. */
export interface SessionUser {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  twoFactorEnabled: boolean;
}

export interface SignedIn {
  user: SessionUser;
  sessionToken: string;
  activeOrganizationId: string | null;
}

/** The session behind the request's cookie, when the account is still active (not deleted or banned). */
export async function signedInFrom(headers: Headers): Promise<SignedIn | null> {
  const session = await auth.api.getSession({ headers });
  if (!session || !(await isUserActive(session.user.id))) return null;
  const { user } = session;
  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      emailVerified: user.emailVerified,
      twoFactorEnabled: user.twoFactorEnabled === true,
    },
    sessionToken: session.session.token,
    activeOrganizationId: session.session.activeOrganizationId ?? null,
  };
}

/**
 * An instance administrator (DATA-20): a verified address that
 * `INSTANCE_ADMIN_EMAILS` names. Unverified addresses never count, so
 * nobody can sign up as the administrator's address.
 */
export function isInstanceAdmin(person: { email: string; emailVerified: boolean }): boolean {
  return person.emailVerified && env.INSTANCE_ADMIN_EMAILS.includes(person.email.toLowerCase());
}

/** The session lookup, once per request however many guards ask for it. */
const signedInByRequest = new WeakMap<Request, Promise<SignedIn | null>>();

function signedInFor(request: Request): Promise<SignedIn | null> {
  let pending = signedInByRequest.get(request);
  if (!pending) {
    pending = signedInFrom(request.headers);
    signedInByRequest.set(request, pending);
  }
  return pending;
}

/**
 * Routes for a signed-in person that need no active organization:
 * - `signedIn: true` resolves `signedIn` from the session cookie (401 without one).
 * - `instanceAdmin: true` also requires an instance administrator (403).
 */
export const sessionAccess = new Elysia({ name: "session-access" })
  .macro("signedIn", {
    async resolve({ request, status }) {
      const signedIn = await signedInFor(request);
      if (!signedIn) return status(401, { error: "Unauthorized" });
      return { signedIn };
    },
  })
  .macro("instanceAdmin", {
    signedIn: true,
    // Elysia runs this before `signedIn`'s resolve on one guard: read the memoised lookup, not the context.
    async beforeHandle({ request, status }) {
      const signedIn = await signedInFor(request);
      return !signedIn || isInstanceAdmin(signedIn.user)
        ? undefined
        : status(403, { error: "This needs an instance administrator (INSTANCE_ADMIN_EMAILS)" });
    },
  });
