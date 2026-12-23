import { useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { ChevronRight } from "@untitledui/icons";
import { toast } from "sonner";

import type { OrganizationSummary } from "#app/features/organizations/api/organization.functions";
import { switchOrganization } from "#app/features/organizations/api/organization-actions";
import { initialsOf } from "#app/lib/initials";
import { DEFAULT_REDIRECT } from "#app/lib/redirect";

/** Lists the user's organizations so one can be made active. */
export function OrganizationPicker({ organizations }: { organizations: OrganizationSummary[] }) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);

  async function choose(organizationId: string) {
    setPendingId(organizationId);
    const result = await switchOrganization(organizationId);
    if (!result.ok) {
      toast.error(result.message, { duration: Infinity });
      setPendingId(null);
      return;
    }
    await router.invalidate();
    router.history.push(DEFAULT_REDIRECT);
  }

  return (
    <ul className="flex flex-col">
      {organizations.map((organization) => (
        <li key={organization.id}>
          <button
            type="button"
            className="hover:bg-secondary focus-visible:ring-ring flex w-full items-center gap-3 rounded-lg p-2 text-left transition-colors outline-none focus-visible:ring-2 disabled:opacity-50"
            disabled={pendingId !== null}
            onClick={() => {
              void choose(organization.id);
            }}
          >
            <span
              aria-hidden
              className="bg-primary-solid flex size-8 shrink-0 items-center justify-center rounded-md text-xs font-semibold text-white"
            >
              {initialsOf(organization.name)}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-foreground truncate text-sm font-medium">{organization.name}</span>
              <span className="text-muted-foreground truncate text-xs first-letter:uppercase">
                {organization.parentName ? `${organization.role} · in ${organization.parentName}` : organization.role}
              </span>
            </span>
            <ChevronRight aria-hidden className="text-quaternary size-4 shrink-0" />
          </button>
        </li>
      ))}
    </ul>
  );
}
