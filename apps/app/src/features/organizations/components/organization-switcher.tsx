import { useState } from "react";
import { Link, useRouter } from "@tanstack/react-router";
import { Building2, Check, ChevronsUpDown, Plus } from "lucide-react";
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
    router.history.push("/library");
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger render={<SidebarMenuButton size="lg" disabled={switching} />}>
            <Building2 />
            <span className="grid flex-1 text-left leading-tight">
              <span className="truncate font-medium">{active.name}</span>
              <span className="text-muted-foreground truncate text-[11px] capitalize">{active.role}</span>
            </span>
            <ChevronsUpDown className="ml-auto" />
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
                  <span className="flex-1 truncate">{organization.name}</span>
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
