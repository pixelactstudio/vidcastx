import { Link, useRouterState } from "@tanstack/react-router";

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarSeparator,
  SidebarTrigger,
} from "@vidcastx/ui/components/sidebar";

import type { NavItem } from "#app/features/shell/constants/nav-items";
import { BrandMark } from "#app/components/brand-mark";
import { OrganizationSwitcher, useCanManage } from "#app/features/organizations";
import { SystemStatusLine } from "#app/features/shell/components/system-status-line";
import { UserMenu } from "#app/features/shell/components/user-menu";
import { SETTINGS_ENTRY, sidebarGroupsFor } from "#app/features/shell/constants/nav-items";
import { useNavCounts } from "#app/features/shell/hooks/use-nav-counts";
import { isNavItemActive } from "#app/features/shell/utils/nav-active";

interface AppSidebarProps {
  user: { name: string; email: string; image?: string | null };
}

function NavEntry({ item, pathname, count }: { item: NavItem; pathname: string; count?: number }) {
  const Icon = item.icon;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton isActive={isNavItemActive(pathname, item)} render={<Link to={item.to} />}>
        <Icon />
        <span>{item.label}</span>
      </SidebarMenuButton>
      {count ? <SidebarMenuBadge className="text-quaternary font-mono">{count}</SidebarMenuBadge> : null}
    </SidebarMenuItem>
  );
}

export function AppSidebar({ user }: AppSidebarProps) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const canManage = useCanManage();
  const counts = useNavCounts();

  return (
    <Sidebar variant="inset">
      <SidebarHeader className="gap-3 px-3 pt-4">
        <div className="flex items-center justify-between pr-1 pl-2">
          <Link to="/home" aria-label="Vidcastx home" className="rounded-md">
            <BrandMark />
          </Link>
          <SidebarTrigger className="text-quaternary hidden md:inline-flex" />
        </div>
        <OrganizationSwitcher />
      </SidebarHeader>
      <SidebarContent className="gap-0 px-1">
        {sidebarGroupsFor(canManage).map((group) => (
          <SidebarGroup key={group.label ?? "general"} className="py-0.5">
            {group.label ? <SidebarGroupLabel className="pt-3">{group.label}</SidebarGroupLabel> : null}
            <SidebarGroupContent>
              <SidebarMenu className="gap-0.5">
                {group.items.map((item) => (
                  <NavEntry key={item.label} item={item} pathname={pathname} count={counts[item.to]} />
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter className="gap-0.5 px-3 pb-3">
        <SidebarMenu>
          <NavEntry item={SETTINGS_ENTRY} pathname={pathname} />
        </SidebarMenu>
        <SystemStatusLine />
        <SidebarSeparator className="mx-0 my-2" />
        <UserMenu name={user.name} email={user.email} image={user.image ?? null} />
      </SidebarFooter>
    </Sidebar>
  );
}
