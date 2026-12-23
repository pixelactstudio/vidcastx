import { useState } from "react";
import { Link, useRouter } from "@tanstack/react-router";
import { Check, ChevronsUpDown, Plus } from "lucide-react";
import { toast } from "sonner";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@vidcastx/ui/components/sidebar";

import { switchOrganization } from "#app/features/organizations/api/organization-actions";
import { useActiveOrg } from "#app/features/organizations/hooks/use-active-org";
import { initialsOf } from "#app/lib/initials";

export function OrganizationSwitcher() {
  const router = useRouter();
  const active = useActiveOrg();
  const [switching, setSwitching] = useState(false);

  async function choose(organizationId: string) {
    if (organizationId === active.id) return;
    setSwitching(true);
    const result = await switchOrganization(organizationId);
    setSwitching(false);
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    await router.invalidate();
    router.history.push("/home");
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger render={<SidebarMenuButton size="lg" disabled={switching} />}>
            <span
              aria-hidden
              className="bg-primary-solid flex size-8 shrink-0 items-center justify-center rounded-md text-xs font-semibold text-white uppercase"
            >
              {initialsOf(active.name)}
            </span>
            <span className="grid flex-1 text-left">
              <span className="text-foreground truncate text-sm font-semibold">{active.name}</span>
              <span className="text-muted-foreground truncate text-xs font-normal first-letter:uppercase">
                {active.viaParent ? `${active.role}, through the parent` : active.role}
              </span>
            </span>
            <ChevronsUpDown className="ml-auto size-4!" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="min-w-56">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Organizations</DropdownMenuLabel>
              {active.organizations.map((organization) => (
                <DropdownMenuItem
                  key={organization.id}
                  onClick={() => {
                    void choose(organization.id);
                  }}
                >
                  <span className="flex flex-1 flex-col truncate">
                    <span className="truncate">{organization.name}</span>
                    {organization.parentName ? (
                      <span className="text-muted-foreground truncate text-xs">in {organization.parentName}</span>
                    ) : null}
                  </span>
                  {organization.id === active.id ? <Check /> : null}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem render={<Link to="/create-organization" />}>
              <Plus />
              Create organization
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
