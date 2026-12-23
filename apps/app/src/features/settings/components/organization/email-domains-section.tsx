import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";

import type { OrganizationDomain } from "#app/features/settings/api/organization-domains";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { SettingsSection } from "#app/components/settings-section";
import { useActiveOrg } from "#app/features/organizations";
import {
  organizationDomainsQueryOptions,
  useRemoveOrganizationDomain,
} from "#app/features/settings/api/organization-domains";
import { AddDomainDialog } from "#app/features/settings/components/organization/add-domain-dialog";
import { DomainRow } from "#app/features/settings/components/organization/domain-row";
import { LoadError } from "#app/features/settings/components/shared/load-error";
import { RowsSkeleton } from "#app/features/settings/components/shared/rows-skeleton";

/** Email domains: people who sign up with a verified address at one join the organization (CFGP-12). */
export function EmailDomainsSection() {
  const { id: orgId } = useActiveOrg();
  const domains = useQuery(organizationDomainsQueryOptions(orgId));
  const remove = useRemoveOrganizationDomain();
  const [removing, setRemoving] = useState<OrganizationDomain | null>(null);
  const [adding, setAdding] = useState(false);

  return (
    <>
      <SettingsSection
        title="Email domains"
        description="People who sign up with a verified address at one of these domains join on their own."
      >
        {domains.isPending ? <RowsSkeleton rows={2} /> : null}
        {domains.isLoadingError ? (
          <LoadError
            title="The domains could not be loaded"
            error={domains.error}
            onRetry={() => {
              void domains.refetch();
            }}
          />
        ) : null}
        {domains.data && domains.data.length > 0 ? (
          <ul className="flex flex-col" aria-label="Email domains">
            {domains.data.map((domain) => (
              <DomainRow
                key={domain.id}
                domain={domain}
                onRemove={() => {
                  setRemoving(domain);
                }}
              />
            ))}
          </ul>
        ) : null}
        <Button
          variant="outline"
          className="self-start"
          onClick={() => {
            setAdding(true);
          }}
        >
          <Plus />
          Add domain
        </Button>
      </SettingsSection>
      <AddDomainDialog open={adding} onOpenChange={setAdding} />
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title={`Remove ${removing?.domain ?? "this domain"}?`}
        description="New people with an address there no longer join on their own. Members who joined stay."
        confirmLabel="Remove domain"
        destructive
        pending={remove.isPending}
        onConfirm={() => {
          if (!removing) return;
          remove.mutate(removing.id, {
            onSuccess: () => {
              setRemoving(null);
            },
          });
        }}
      />
    </>
  );
}
