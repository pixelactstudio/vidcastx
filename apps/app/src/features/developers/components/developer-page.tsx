import type { ReactNode } from "react";

import { PageHeader } from "#app/components/page-header";
import { RestrictedState } from "#app/components/restricted-state";
import { useActiveOrg } from "#app/features/organizations";
import { canManageDeveloperTools } from "#app/lib/permissions";

/** A page for owners and admins: everyone else sees its title and why they cannot use it. */
export function ManagersOnly({ title, what, children }: { title: string; what: string; children: ReactNode }) {
  const { role } = useActiveOrg();
  if (canManageDeveloperTools(role)) return children;
  return (
    <>
      <PageHeader title={title} />
      <RestrictedState what={what} />
    </>
  );
}
