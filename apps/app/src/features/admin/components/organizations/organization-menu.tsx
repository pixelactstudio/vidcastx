import { DotsVertical, Globe01, RefreshCcw01, SlashCircle01, Trash01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";

import type { AdminOrganization } from "#app/features/admin/api/admin-api";

export interface OrganizationActions {
  onDomains: (organization: AdminOrganization) => void;
  onSuspend: (organization: AdminOrganization) => void;
  onRestore: (organization: AdminOrganization) => void;
  onDelete: (organization: AdminOrganization) => void;
}

/** What can be done with an organization; a deleted one is left alone. */
export function OrganizationMenu({
  organization,
  onDomains,
  onSuspend,
  onRestore,
  onDelete,
}: OrganizationActions & { organization: AdminOrganization }) {
  if (organization.deletedAt) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${organization.name}`} />}
      >
        <DotsVertical />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem
          onClick={() => {
            onDomains(organization);
          }}
        >
          <Globe01 />
          Email domains
        </DropdownMenuItem>
        {organization.suspended ? (
          <DropdownMenuItem
            onClick={() => {
              onRestore(organization);
            }}
          >
            <RefreshCcw01 />
            Restore
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem
            onClick={() => {
              onSuspend(organization);
            }}
          >
            <SlashCircle01 />
            Suspend
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          onClick={() => {
            onDelete(organization);
          }}
        >
          <Trash01 />
          Delete organization
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
