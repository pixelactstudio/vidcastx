import { ChevronDown, DotsVertical, Globe01, Trash01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuItemText,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";
import { Spinner } from "@vidcastx/ui/components/spinner";

import type { AutoJoinRole, OrganizationDomain } from "#app/features/settings/api/organization-domains";
import { CopyField } from "#app/components/copy-field";
import { IconTile } from "#app/components/icon-tile";
import { ListRow } from "#app/components/list-row";
import { StatusBadge } from "#app/components/status-badge";
import {
  useUpdateOrganizationDomain,
  useVerifyOrganizationDomain,
} from "#app/features/settings/api/organization-domains";
import { errorMessage } from "#app/lib/api-error";

const JOIN_ROLES: { value: AutoJoinRole; label: string; description: string }[] = [
  { value: "member", label: "Member", description: "Uploads and edits videos" },
  { value: "viewer", label: "Viewer", description: "Watches, changes nothing" },
];

const ROLE_NAMES: Record<AutoJoinRole, string> = { member: "Member", viewer: "Viewer" };

function RoleChoices({ domain }: { domain: OrganizationDomain }) {
  const update = useUpdateOrganizationDomain();
  return (
    <DropdownMenuRadioGroup
      value={domain.autoJoinRole}
      onValueChange={(next: unknown) => {
        const role = JOIN_ROLES.find((option) => option.value === next)?.value;
        if (role && role !== domain.autoJoinRole) update.mutate({ id: domain.id, autoJoinRole: role });
      }}
    >
      {JOIN_ROLES.map((option) => (
        <DropdownMenuRadioItem key={option.value} value={option.value}>
          <DropdownMenuItemText title={option.label} description={option.description} />
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  );
}

/** Where to put the record that proves the domain is yours, and the check of it. */
function Verification({ domain }: { domain: OrganizationDomain }) {
  const verify = useVerifyOrganizationDomain();
  return (
    <div className="bg-secondary flex flex-col gap-4 rounded-lg p-4">
      <p className="text-secondary-foreground text-sm">
        Add this TXT record where the domain is managed, then press Verify.
      </p>
      <CopyField id={`${domain.id}-name`} label="Name" value={domain.verificationRecord.name} />
      <CopyField id={`${domain.id}-value`} label="Value" value={domain.verificationRecord.value} />
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="outline"
          size="xs"
          disabled={verify.isPending}
          aria-label={`Verify ${domain.domain}`}
          onClick={() => {
            verify.mutate(domain.id);
          }}
        >
          {verify.isPending ? <Spinner /> : null}
          Verify
        </Button>
        <p role="status" className="text-destructive min-w-0 flex-1 text-xs">
          {verify.isError ? errorMessage(verify.error) : null}
        </p>
      </div>
    </div>
  );
}

export function DomainRow({ domain, onRemove }: { domain: OrganizationDomain; onRemove: () => void }) {
  const role = ROLE_NAMES[domain.autoJoinRole];
  const joinsAs = `new people join as ${role.toLowerCase()}s.`;
  return (
    <ListRow
      wrap
      lead={<IconTile icon={Globe01} small />}
      title={domain.domain}
      badges={domain.verified ? null : <StatusBadge status="Unverified" />}
      description={domain.verified ? `Verified. New ${joinsAs.slice(4)}` : `Later, ${joinsAs}`}
      below={domain.verified ? undefined : <Verification domain={domain} />}
      end={
        <>
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={`Role for ${domain.domain}: ${role}`}
              render={<Button variant="ghost" size="xs" className="max-md:hidden" />}
            >
              {role}
              <ChevronDown />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <RoleChoices domain={domain} />
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={`Actions for ${domain.domain}`}
              render={<Button variant="ghost" size="icon-sm" />}
            >
              <DotsVertical />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              {/* A phone has no room for the role beside the name. */}
              <div className="md:hidden">
                <RoleChoices domain={domain} />
                <DropdownMenuSeparator />
              </div>
              <DropdownMenuItem variant="destructive" onClick={onRemove}>
                <Trash01 />
                Remove domain
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      }
    />
  );
}
