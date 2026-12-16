import { useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { toast } from "sonner";

import { Button } from "@vidcastx/ui/components/button";

import type { OrganizationSummary } from "#app/features/organizations/api/organization.functions";
import { switchOrganization } from "#app/features/organizations/api/organization-actions";
import { DEFAULT_REDIRECT } from "#app/lib/redirect";

/** Lists the user's organizations so one can be made active. */
export function OrganizationPicker({ organizations }: { organizations: OrganizationSummary[] }) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);

  async function choose(organizationId: string) {
    setPendingId(organizationId);
    const result = await switchOrganization(organizationId);
    if (!result.ok) {
      toast.error(result.message);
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
          <Button
            type="button"
            variant="outline"
            className="w-full justify-start"
            disabled={pendingId !== null}
            onClick={() => {
              void choose(organization.id);
            }}
          >
            <span className="flex-1 truncate text-left">{organization.name}</span>
            {organization.parentName ? (
              <span className="text-muted-foreground truncate text-[11px]">in {organization.parentName}</span>
            ) : null}
          </Button>
        </li>
      ))}
    </ul>
  );
}
