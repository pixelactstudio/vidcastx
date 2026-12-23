import type { ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";

import { cn } from "@vidcastx/ui/lib/utils";

import { useActiveOrg, useCanManage } from "#app/features/organizations";
import { settingsGroupsFor } from "#app/features/shell/constants/nav-items";
import { isNavItemActive } from "#app/features/shell/utils/nav-active";

const ENTRY =
  "text-muted-foreground hover:bg-secondary hover:text-foreground flex shrink-0 items-center gap-2 rounded-md px-2.5 py-[7px] text-sm font-medium transition-colors";
const ACTIVE = "bg-secondary text-foreground font-semibold";

/** The settings area's own grouped navigation, beside every settings page. */
function SettingsNav() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const canManage = useCanManage();
  const { instanceAdmin } = useActiveOrg();

  return (
    <nav
      aria-label="Settings"
      className="flex gap-1 overflow-x-auto lg:w-50 lg:shrink-0 lg:flex-col lg:gap-5 lg:overflow-visible"
    >
      {settingsGroupsFor(canManage).map((group) => (
        <div key={group.label} className="flex gap-1 lg:flex-col">
          <p className="text-quaternary hidden px-2.5 text-xs font-medium lg:block">{group.label}</p>
          {group.items.map((item) => (
            <Link key={item.to} to={item.to} className={cn(ENTRY, isNavItemActive(pathname, item) && ACTIVE)}>
              <span className="flex-1">{item.label}</span>
            </Link>
          ))}
          {group.label === "Server" && instanceAdmin ? (
            <Link to="/admin" className={ENTRY}>
              <span className="flex-1">Instance admin</span>
              <span className="text-quaternary rounded-sm border px-1.5 text-xs">Admin</span>
            </Link>
          ) : null}
        </div>
      ))}
    </nav>
  );
}

/** Settings pages: the grouped settings navigation on the left, the page on the right. */
export function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-10">
      <SettingsNav />
      <div className="flex min-w-0 flex-1 flex-col gap-8">{children}</div>
    </div>
  );
}
