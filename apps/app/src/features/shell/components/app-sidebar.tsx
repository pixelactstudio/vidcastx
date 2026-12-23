import type { ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  ArrowLeft,
  BookOpen01,
  Building02,
  ChevronRightDouble,
  Globe01,
  LinkExternal01,
  Users01,
} from "@untitledui/icons";

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarItem,
} from "@vidcastx/ui/components/sidebar";
import { cn } from "@vidcastx/ui/lib/utils";

import type { NavItem } from "#app/features/shell/constants/nav-items";
import { BrandMark } from "#app/components/brand-mark";
import { env } from "#app/env";
import { OrganizationSwitcher, useCanEdit, useCanManage } from "#app/features/organizations";
import {
  isSettingsPath,
  SETTINGS_ENTRY,
  settingsGroupsFor,
  sidebarGroupsFor,
} from "#app/features/shell/constants/nav-items";
import { useNavCounts } from "#app/features/shell/hooks/use-nav-counts";
import { isNavItemActive } from "#app/features/shell/utils/nav-active";

export interface SidebarProps {
  /** The 64px version with icons only. */
  rail?: boolean;
  /** On the rail: opens the full sidebar over the page. */
  onExpand?: () => void;
  /** In the phone's drawer, where "Settings" opens the list of the settings pages. */
  phone?: boolean;
}

/** The logo, and whatever names the place you are in under it. */
function Brand({ rail, children }: { rail: boolean; children?: ReactNode }) {
  return (
    <SidebarHeader>
      <Link
        to="/home"
        aria-label={`${env.VITE_PRODUCT_NAME} home`}
        className={cn(
          "focus-visible:ring-sidebar-ring mx-3 flex h-16 items-center rounded-md px-2 outline-none focus-visible:ring-2",
          rail && "justify-center px-0",
        )}
      >
        <BrandMark iconOnly={rail} />
      </Link>
      {children}
    </SidebarHeader>
  );
}

function BackToApp() {
  return (
    <SidebarGroup>
      <SidebarItem icon={<ArrowLeft />} label="Back to the app" render={<Link to="/home" />} />
    </SidebarGroup>
  );
}

/** The documentation link and, on the rail, the button that opens the full sidebar. */
function Footer({ rail, onExpand, children }: SidebarProps & { children?: ReactNode }) {
  return (
    <SidebarFooter>
      <ul className="flex flex-col">
        {env.VITE_DOCS_URL ? (
          <SidebarItem
            icon={<BookOpen01 />}
            label="Documentation"
            end={<LinkExternal01 className="text-icon size-4" />}
            render={<a href={env.VITE_DOCS_URL} target="_blank" rel="noreferrer" />}
          />
        ) : null}
        {children}
        {rail && onExpand ? (
          <SidebarItem icon={<ChevronRightDouble />} label="Expand sidebar" onClick={onExpand} />
        ) : null}
      </ul>
    </SidebarFooter>
  );
}

function NavEntry({ item, pathname, count }: { item: NavItem; pathname: string; count?: number }) {
  const Icon = item.icon;
  return (
    <SidebarItem
      icon={<Icon />}
      label={item.label}
      active={isNavItemActive(pathname, item)}
      render={<Link to={item.to} />}
      end={count ? <span className="text-quaternary text-xs font-medium tabular-nums">{count}</span> : null}
    />
  );
}

/** The signed-in app's navigation: the app's own, or inside settings the settings area's. */
export function AppSidebar({ rail = false, onExpand, phone = false }: SidebarProps) {
  // A page that does not exist marks nothing, whatever its address starts with.
  const pathname = useRouterState({
    select: (state) => (state.matches.some((match) => match.routeId === "/$") ? "" : state.location.pathname),
  });
  const canManage = useCanManage();
  const canEdit = useCanEdit();
  const counts = useNavCounts();
  const settings = isSettingsPath(pathname);
  const groups = settings ? settingsGroupsFor({ canManage, canEdit }) : sidebarGroupsFor({ canManage, canEdit });

  return (
    <Sidebar rail={rail}>
      <Brand rail={rail}>
        <div className={cn("px-3", rail && "flex justify-center px-0")}>
          <OrganizationSwitcher rail={rail} />
        </div>
      </Brand>
      <SidebarContent>
        <nav aria-label={settings ? "Settings" : "Main"} className="flex flex-col gap-5">
          {settings ? <BackToApp /> : null}
          {groups.map((group) => (
            <SidebarGroup key={group.label ?? "home"} label={group.label ?? undefined}>
              {group.items.map((item) => (
                <NavEntry
                  key={item.label}
                  item={item}
                  pathname={pathname}
                  count={settings ? undefined : counts[item.to]}
                />
              ))}
            </SidebarGroup>
          ))}
        </nav>
      </SidebarContent>
      <Footer rail={rail} onExpand={onExpand}>
        {settings ? null : (
          <NavEntry item={phone ? { ...SETTINGS_ENTRY, to: "/settings" } : SETTINGS_ENTRY} pathname={pathname} />
        )}
      </Footer>
    </Sidebar>
  );
}

/** The sections of the instance administrator's page, kept in its address. */
export type InstanceSection = "accounts" | "organizations" | "domains";

const INSTANCE_SECTIONS = [
  { section: "accounts", label: "Accounts", icon: Users01 },
  { section: "organizations", label: "Organizations", icon: Building02 },
  { section: "domains", label: "Domains", icon: Globe01 },
] as const;

/** The instance administrator's navigation. It stands outside any organization, so it has no switcher. */
export function InstanceSidebar({ rail = false, onExpand, current }: SidebarProps & { current: InstanceSection }) {
  return (
    <Sidebar rail={rail}>
      <Brand rail={rail} />
      <SidebarContent>
        <nav aria-label="Instance administration" className="flex flex-col gap-5">
          <BackToApp />
          <SidebarGroup label="Instance administration">
            {INSTANCE_SECTIONS.map(({ section, label, icon: Icon }) => (
              <SidebarItem
                key={section}
                icon={<Icon />}
                label={label}
                active={section === current}
                render={<Link to="/admin" search={{ section }} />}
              />
            ))}
          </SidebarGroup>
        </nav>
      </SidebarContent>
      <Footer rail={rail} onExpand={onExpand} />
    </Sidebar>
  );
}
