import { APIError } from "better-auth";

import { and, eq, lte, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { invitation, organization } from "@vidcastx/database/schema/auth-schema";

/**
 * Refuses a change to an organization that is being deleted: no new
 * invitations, members, role changes or renames during the grace period.
 */
export async function assertOrganizationLive(organizationId: string): Promise<void> {
  const [row] = await db
    .select({ deletedAt: organization.deletedAt })
    .from(organization)
    .where(eq(organization.id, organizationId))
    .limit(1);
  if (row?.deletedAt) {
    throw new APIError("FORBIDDEN", {
      code: "ORGANIZATION_DELETED",
      message: "This organization is being deleted.",
    });
  }
}

/**
 * Better Auth leaves an expired invitation `pending` and does not see it when
 * the address is invited again, so the new row would collide with the
 * expired one on the unique pending index. Cancel the expired ones first.
 */
export async function cancelExpiredInvitations(organizationId: string, email: string, now = new Date()) {
  await db
    .update(invitation)
    .set({ status: "canceled" })
    .where(
      and(
        eq(invitation.organizationId, organizationId),
        eq(sql`lower(${invitation.email})`, email.toLowerCase()),
        eq(invitation.status, "pending"),
        lte(invitation.expiresAt, now),
      ),
    );
}
