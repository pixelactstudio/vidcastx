import { alias, and, eq, isNull, like, ne, notExists } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { member, organization, user } from "@vidcastx/database/schema/auth-schema";

/** Better Auth stores several roles as a comma-separated list. */
const OWNER_ROLE = "%owner%";

/**
 * Names of the live organizations (not being deleted) where `userId` is the
 * only owner. Such a user cannot leave without stranding the organization:
 * only an owner can make someone else an owner or delete it.
 */
export async function organizationsOnlyOwnedBy(userId: string): Promise<string[]> {
  const otherOwner = alias(member, "other_owner");
  const rows = await db
    .select({ name: organization.name })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(
      and(
        eq(member.userId, userId),
        like(member.role, OWNER_ROLE),
        isNull(organization.deletedAt),
        notExists(
          db
            .select({ id: otherOwner.id })
            .from(otherOwner)
            // An owner whose own account is being deleted does not count.
            .innerJoin(user, and(eq(user.id, otherOwner.userId), isNull(user.deletedAt)))
            .where(
              and(
                eq(otherOwner.organizationId, member.organizationId),
                ne(otherOwner.userId, userId),
                like(otherOwner.role, OWNER_ROLE),
              ),
            ),
        ),
      ),
    )
    .orderBy(organization.name);
  return rows.map((row) => row.name);
}
