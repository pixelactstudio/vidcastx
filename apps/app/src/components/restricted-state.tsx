import { Lock01 } from "@untitledui/icons";

import { EmptyState } from "#app/components/empty-state";

/** Shown instead of a page the signed-in role may not use. The API refuses it too. */
export function RestrictedState({ what, organization }: { what: string; organization?: string }) {
  return (
    <EmptyState
      icon={Lock01}
      title="Owners and admins only"
      description={
        organization
          ? `Ask an owner or admin of ${organization} to manage ${what}.`
          : `Ask an owner or admin of this organization if you need to manage ${what}.`
      }
    />
  );
}
