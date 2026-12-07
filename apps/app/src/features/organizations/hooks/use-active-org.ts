import { use } from "react";

import type { ActiveOrg } from "#app/features/organizations/context/active-org-context";
import { ActiveOrgContext } from "#app/features/organizations/context/active-org-context";
import { canManage } from "#app/lib/permissions";

/** The organization the signed-in user is working in. Only valid below the app shell. */
export function useActiveOrg(): ActiveOrg {
  const value = use(ActiveOrgContext);
  if (!value) throw new Error("useActiveOrg must be used inside the app shell");
  return value;
}

/** Whether the user may run destructive operations in the active organization. */
export function useCanManage(): boolean {
  return canManage(useActiveOrg().role);
}
