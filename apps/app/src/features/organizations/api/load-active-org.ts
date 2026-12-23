import type { ActiveOrg } from "#app/features/organizations/context/active-org-context";
import type { AppSession } from "#app/lib/auth.functions";
import { getOrganizationContext } from "#app/features/organizations/api/organization.functions";
import { preloadCache } from "#app/lib/preload-cache";

/**
 * The session's active organization as the app shell needs it, and why it may be blocked. Null when the
 * session has none it can open.
 */
export async function loadActiveOrg(
  session: AppSession,
  cause: "enter" | "stay" | "preload",
): Promise<{ activeOrg: ActiveOrg; blocked: "two_factor_required" | "org_suspended" | null } | null> {
  const orgId = session.session.activeOrganizationId;
  if (!session.user.hasOrganization || !orgId) return null;

  const organization = await preloadCache.get(`organization:${orgId}`, cause, () => getOrganizationContext());
  const active = organization.organizations.find((entry) => entry.id === orgId);
  const blocked =
    organization.blocked === "two_factor_required" || organization.blocked === "org_suspended"
      ? organization.blocked
      : null;
  if (!active || (organization.blocked !== null && blocked === null)) return null;

  return {
    activeOrg: {
      id: active.id,
      name: active.name,
      role: organization.role ?? active.role,
      organizations: organization.organizations,
      viaParent: active.viaParent,
      folderLimited: organization.folderLimited,
      instanceAdmin: organization.instanceAdmin,
    },
    blocked,
  };
}
