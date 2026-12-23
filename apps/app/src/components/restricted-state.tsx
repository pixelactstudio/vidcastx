import { Lock01 } from "@untitledui/icons";

import { EmptyState } from "#app/components/empty-state";

/** Shown instead of a page the signed-in role may not use. The API refuses it too. */
export function RestrictedState({
  what,
  organization,
  need,
}: {
  what: string;
  organization?: string;
  /** A page's own reason to ask, completing "Ask an owner or admin …". */
  need?: string;
}) {
  const ask = organization
    ? `of ${organization} to manage ${what}`
    : `of this organization if you need to manage ${what}`;
  return (
    <EmptyState
      icon={Lock01}
      title="Owners and admins only"
      description={`Ask an owner or admin ${need ?? ask}.`}
    />
  );
}
