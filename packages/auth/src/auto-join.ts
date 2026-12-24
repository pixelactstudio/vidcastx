import { and, eq, isNotNull, isNull } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { organizationDomains } from "@vidcastx/database/schema/access-schema";
import { member, organization } from "@vidcastx/database/schema/auth-schema";
import { generateId } from "@vidcastx/database/utils/id";

import { personLabel, recordAuditEvent } from "./audit";
import { hasFolderLimitedInvitation } from "./invitation-folders";
import { emailDomain } from "./sign-in-policy";

interface VerifiedUser {
  id: string;
  name?: string | null | undefined;
  email: string;
  emailVerified: boolean;
}

/**
 * Adds someone whose address was just verified to every live organization
 * that verified the address's domain, with the role the organization chose.
 * Returns the organizations joined. Someone already in an organization keeps
 * their membership and role.
 */
export async function joinOrganizationsByDomain(person: VerifiedUser): Promise<string[]> {
  if (!person.emailVerified) return [];
  const domain = emailDomain(person.email);
  if (!domain) return [];

  const claims = await db
    .select({ orgId: organizationDomains.orgId, role: organizationDomains.autoJoinRole })
    .from(organizationDomains)
    .innerJoin(organization, eq(organization.id, organizationDomains.orgId))
    .where(
      and(
        eq(organizationDomains.domain, domain),
        isNotNull(organizationDomains.verifiedAt),
        isNull(organization.deletedAt),
        isNull(organization.suspendedAt),
      ),
    );

  const joined: string[] = [];
  for (const claim of claims) {
    // A folder-limited invitation was chosen on purpose: they join through it, with its limit.
    if (await hasFolderLimitedInvitation(claim.orgId, person.email, new Date())) continue;
    const inserted = await db
      .insert(member)
      .values({
        id: generateId("mem"),
        organizationId: claim.orgId,
        userId: person.id,
        role: claim.role,
        createdAt: new Date(),
      })
      .onConflictDoNothing()
      .returning({ id: member.id });
    const [created] = inserted;
    if (!created) continue;
    joined.push(claim.orgId);
    await recordAuditEvent({
      orgId: claim.orgId,
      actor: { type: "system", label: "Vidcastx" },
      action: "member.auto_joined",
      targetType: "member",
      targetId: created.id,
      targetLabel: personLabel(person),
      details: { role: claim.role, domain },
    });
  }
  return joined;
}
