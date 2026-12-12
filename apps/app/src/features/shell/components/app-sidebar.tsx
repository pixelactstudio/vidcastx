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
  SidebarMenuButton,
  SidebarMenuItem,
} from "@vidcastx/ui/components/sidebar";

import type { NavItem } from "#app/features/shell/constants/nav-items";
import { BrandMark } from "#app/components/brand-mark";
import { OrganizationSwitcher, useCanManage } from "#app/features/organizations";
import { UserMenu } from "#app/features/shell/components/user-menu";
import { navGroupsFor } from "#app/features/shell/constants/nav-items";
import { isNavItemActive } from "#app/features/shell/utils/nav-active";

interface AppSidebarProps {
  user: { name: string; email: string };
}

const ACTIVE_MARK =
  "relative data-active:before:absolute data-active:before:inset-y-1.5 data-active:before:left-0 data-active:before:w-0.5 data-active:before:bg-primary";

function NavEntry({ item, pathname }: { item: NavItem; pathname: string }) {
  const Icon = item.icon;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        className={ACTIVE_MARK}
        isActive={isNavItemActive(pathname, item)}
        render={<Link to={item.to} />}
      >
        <Icon />
        <span>{item.label}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

export function AppSidebar({ user }: AppSidebarProps) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const canManage = useCanManage();

  return (
    <Sidebar>
      <SidebarHeader className="gap-3">
        <Link to="/home" className="flex h-8 items-center px-2" aria-label="Vidcastx home">
          <BrandMark />
        </Link>
        <OrganizationSwitcher />
      </SidebarHeader>
      <SidebarContent>
        {navGroupsFor(canManage).map((group) => (
          <SidebarGroup key={group.label ?? "general"} className="py-1">
            {group.label ? <SidebarGroupLabel>{group.label}</SidebarGroupLabel> : null}
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => (
                  <NavEntry key={item.label} item={item} pathname={pathname} />
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter className="border-t">
        <UserMenu name={user.name} email={user.email} />
      </SidebarFooter>
    </Sidebar>
  );
}
