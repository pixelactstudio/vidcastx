import { and, eq, gt, isNull, like, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { invitation, member, organization, user } from "@vidcastx/database/schema/auth-schema";

/** `open`: anyone may sign up and create organizations. `invite-only`: only people with an invitation. */
export const SIGN_UP_MODES = ["open", "invite-only"] as const;
export type SignUpMode = (typeof SIGN_UP_MODES)[number];

async function hasAnyUser(): Promise<boolean> {
  const rows = await db.select({ id: user.id }).from(user).limit(1);
  return rows.length > 0;
}

/** Whether `email` holds a pending, unexpired invitation to a live organization. */
export async function hasLiveInvitation(email: string, now: Date): Promise<boolean> {
  const rows = await db
    .select({ id: invitation.id })
    .from(invitation)
    .innerJoin(organization, eq(organization.id, invitation.organizationId))
    .where(
      and(
        eq(sql`lower(${invitation.email})`, email.toLowerCase()),
        eq(invitation.status, "pending"),
        gt(invitation.expiresAt, now),
        isNull(organization.deletedAt),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/**
 * Whether an account may be created for `email`. On an invite-only server:
 * the very first account (the operator bootstrapping the install), and
 * anyone holding a live invitation.
 */
export async function maySignUp(mode: SignUpMode, email: string, now = new Date()): Promise<boolean> {
  if (mode === "open") return true;
  return !(await hasAnyUser()) || hasLiveInvitation(email, now);
}

/**
 * Whether `userId` may create an organization. On an invite-only server:
 * while none exists yet (the first account sets up its own), and owners of a
 * live organization; invited members cannot open their own.
 */
export async function mayCreateOrganization(mode: SignUpMode, userId: string): Promise<boolean> {
  if (mode === "open") return true;
  const anyOrganization = await db.select({ id: organization.id }).from(organization).limit(1);
  if (anyOrganization.length === 0) return true;
  const owned = await db
    .select({ id: member.id })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(and(eq(member.userId, userId), like(member.role, "%owner%"), isNull(organization.deletedAt)))
    .limit(1);
  return owned.length > 0;
}
