import { useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { ChevronRight } from "@untitledui/icons";

import { Spinner } from "@vidcastx/ui/components/spinner";

import type { OrganizationSummary } from "#app/features/organizations/api/organization.functions";
import { switchOrganization } from "#app/features/organizations/api/organization-actions";
import { failureToast } from "#app/lib/error-notice";
import { DEFAULT_REDIRECT } from "#app/lib/redirect";

/** Lists organizations so one can be made active. */
export function OrganizationPicker({ organizations }: { organizations: OrganizationSummary[] }) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);

  async function choose(organizationId: string) {
    setPendingId(organizationId);
    const result = await switchOrganization(organizationId);
    if (!result.ok) {
      failureToast("Could not switch organization", result.message);
      setPendingId(null);
      return;
    }
    await router.invalidate();
    router.history.push(DEFAULT_REDIRECT);
  }

  return (
    <ul className="flex flex-col gap-2">
      {organizations.map((organization) => (
        <li key={organization.id}>
          <button
            type="button"
            className="border-input bg-background hover:bg-accent focus-visible:ring-ring flex min-h-12 w-full items-center gap-3 rounded-md border py-2 pr-3 pl-2 text-left transition-colors outline-none focus-visible:ring-2"
            disabled={pendingId !== null}
            aria-busy={pendingId === organization.id}
            onClick={() => {
              void choose(organization.id);
            }}
          >
            <span
              aria-hidden
              className="bg-primary-solid flex size-8 shrink-0 items-center justify-center rounded-sm text-sm font-semibold text-white uppercase"
            >
              {organization.name.trim().charAt(0)}
            </span>
            <span className="flex min-w-0 flex-1 flex-col text-sm">
              <span className="text-foreground truncate font-medium">{organization.name}</span>
              {organization.parentName ? (
                <span className="text-muted-foreground truncate">in {organization.parentName}</span>
              ) : null}
            </span>
            {pendingId === organization.id ? (
              <Spinner className="text-icon" />
            ) : (
              <ChevronRight aria-hidden className="text-icon size-4 shrink-0" />
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}
