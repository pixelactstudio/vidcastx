import type { NavGroup, NavItem } from "#app/features/shell/constants/nav-items";
import { NAV_GROUPS, SETTINGS_GROUPS } from "#app/features/shell/constants/nav-items";
import { isNavItemActive } from "#app/features/shell/utils/nav-active";

export interface Crumb {
  label: string;
  to?: NavItem["to"];
}

function findIn(groups: NavGroup[], pathname: string): { group: NavGroup; item: NavItem } | undefined {
  for (const group of groups) {
    const item = group.items.find((entry) => isNavItemActive(pathname, entry));
    if (item) return { group, item };
  }
  return undefined;
}

/**
 * The top bar's trail for a path: `Settings › <page>` inside settings, `<section> › <page>` for a page in a
 * sidebar section (Media, Developers…), `<organization> › <page>` for Home and Search, and just the
 * organization when the path matches no entry.
 */
export function breadcrumbsFor(pathname: string, organizationName: string): Crumb[] {
  const setting = findIn(SETTINGS_GROUPS, pathname);
  if (setting) return [{ label: "Settings", to: "/settings/organization" }, { label: setting.item.label }];
  const page = findIn(NAV_GROUPS, pathname);
  if (page?.group.label) return [{ label: page.group.label }, { label: page.item.label }];
  if (page) return [{ label: organizationName, to: "/home" }, { label: page.item.label }];
  return [{ label: organizationName }];
}
