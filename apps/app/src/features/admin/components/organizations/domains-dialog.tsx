import { useQuery } from "@tanstack/react-query";
import { Globe01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@vidcastx/ui/components/dialog";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { AdminOrganization } from "#app/features/admin/api/admin-api";
import { IconTile } from "#app/components/icon-tile";
import { ListRow } from "#app/components/list-row";
import { Notice } from "#app/components/notice";
import { adminOrganizationDomainsQueryOptions } from "#app/features/admin/api/admin-api";
import { VerifyButton } from "#app/features/admin/components/domains/verify-button";
import { errorMessage } from "#app/lib/api-error";

function Domains({ organization }: { organization: AdminOrganization }) {
  const domains = useQuery(adminOrganizationDomainsQueryOptions(organization.id));
  if (domains.data) {
    if (domains.data.length === 0) {
      return (
        <p className="text-muted-foreground text-sm">
          {organization.name} has no email domains yet. Its owners and admins add them under Organization.
        </p>
      );
    }
    return (
      <ul aria-label="Domains" className="flex flex-col">
        {domains.data.map((domain) => (
          <ListRow
            key={domain.id}
            lead={<IconTile icon={Globe01} small />}
            title={domain.domain}
            description={domain.verified ? "Verified" : "Not verified"}
            end={
              domain.verified ? null : (
                <VerifyButton organizationId={organization.id} domainId={domain.id} domain={domain.domain} />
              )
            }
          />
        ))}
      </ul>
    );
  }
  if (domains.isError) {
    return (
      <Notice
        kind="error"
        title="The domains could not be loaded"
        action={
          <Button
            size="xs"
            variant="outline"
            onClick={() => {
              void domains.refetch();
            }}
          >
            Try again
          </Button>
        }
      >
        {errorMessage(domains.error, "The server did not answer.")}
      </Notice>
    );
  }
  return (
    <div role="status" aria-label="Loading the domains" className="flex flex-col gap-3">
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
    </div>
  );
}

export function DomainsDialog({
  organization,
  onClose,
}: {
  organization: AdminOrganization | null;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={organization !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Email domains of {organization?.name ?? ""}</DialogTitle>
          <DialogDescription>
            People who sign up with a confirmed address at a verified domain join the organization. Verify one here if
            its owner cannot add the DNS record.
          </DialogDescription>
        </DialogHeader>
        {organization ? <Domains organization={organization} /> : null}
      </DialogContent>
    </Dialog>
  );
}
