import { Lock } from "lucide-react";

import { EmptyState } from "#app/components/empty-state";

/** Shown instead of a page the signed-in role may not use. The API refuses it too. */
export function RestrictedState({ what }: { what: string }) {
  return (
    <EmptyState
      icon={Lock}
      title="Owners and admins only"
      description={`Ask an owner or admin of this organization if you need to manage ${what}.`}
      bare
    />
  );
}
