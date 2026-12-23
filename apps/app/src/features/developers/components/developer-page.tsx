import type { ReactNode } from "react";

import { PageHeader } from "#app/components/page-header";
import { RestrictedState } from "#app/components/restricted-state";
import { useActiveOrg } from "#app/features/organizations";
import { canManageDeveloperTools } from "#app/lib/permissions";

/** A developer page's own column, so its empty and error boxes keep their height instead of filling the window. */
export function DeveloperColumn({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-6 lg:gap-8">{children}</div>;
}

/** A page for owners and admins: everyone else sees its title and why they cannot use it. */
export function ManagersOnly({ title, what, children }: { title: string; what: string; children: ReactNode }) {
  const { role } = useActiveOrg();
  return (
    <DeveloperColumn>
      {canManageDeveloperTools(role) ? (
        children
      ) : (
        <>
          <PageHeader title={title} />
          <RestrictedState what={what} />
        </>
      )}
    </DeveloperColumn>
  );
}
