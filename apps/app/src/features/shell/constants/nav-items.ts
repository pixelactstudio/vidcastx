import type { LinkProps } from "@tanstack/react-router";
import type { ComponentType, SVGProps } from "react";
import {
  BarChart01,
  BarLineChart,
  Building02,
  ClockRewind,
  Code02,
  Database01,
  FileLock01,
  Film01,
  Flag01,
  Folder,
  GitBranch01,
  GraduationHat01,
  HomeLine,
  Key01,
  Rows01,
  SearchLg,
  Server01,
  Settings01,
  Signal01,
  Sliders04,
  Stars01,
  Trash01,
  UploadCloud01,
  User01,
  Users01,
} from "@untitledui/icons";

import { AccessibilityIcon } from "#app/components/accessibility-icon";
import { isNavItemActive } from "#app/features/shell/utils/nav-active";

export type NavTarget = Exclude<LinkProps["to"], undefined>;

export interface NavItem {
  label: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  to: NavTarget;
  /** Other paths that count as this entry, e.g. `/live` for a live stream's own page. */
  matches?: readonly string[];
  /** Sections whose detail pages count as this entry: a video's own page lives in the library. */
  owns?: readonly string[];
  /** Current only on its own path. */
  exact?: boolean;
  /** Shown to owners and admins only; the page and the API refuse everyone else. */
  managersOnly?: boolean;
}

export interface NavGroup {
  /** `null` for the top group, which has no heading. */
  label: string | null;
  items: NavItem[];
  /** Left out for viewers, who can do nothing there. */
  editorsOnly?: boolean;
}

export const NAV_GROUPS: NavGroup[] = [
  { label: null, items: [{ label: "Home", icon: HomeLine, to: "/home" }] },
  {
    label: "Media",
    items: [
      { label: "Library", icon: Folder, to: "/library", owns: ["/videos"] },
      { label: "All videos", icon: Film01, to: "/videos", exact: true },
      { label: "Playlists", icon: Rows01, to: "/playlists" },
      { label: "Live streams", icon: Signal01, to: "/live/streams", matches: ["/live"] },
      { label: "Analytics", icon: BarLineChart, to: "/analytics" },
      { label: "Trash", icon: Trash01, to: "/trash" },
    ],
  },
  {
    label: "Compliance",
    editorsOnly: true,
    items: [
      { label: "Accessibility", icon: AccessibilityIcon, to: "/accessibility" },
      { label: "Reports", icon: Flag01, to: "/reports" },
    ],
  },
  {
    label: "Developers",
    editorsOnly: true,
    items: [
      { label: "API keys", icon: Key01, to: "/developers/api-keys" },
      { label: "Signing keys", icon: FileLock01, to: "/developers/signing-keys" },
      { label: "Webhooks", icon: Code02, to: "/developers/webhooks" },
      { label: "Direct uploads", icon: UploadCloud01, to: "/developers/uploads" },
    ],
  },
];

/** The settings area's sidebar, which takes the place of the app's. */
export const SETTINGS_GROUPS: NavGroup[] = [
  {
    label: "Organization",
    items: [
      { label: "Organization", icon: Building02, to: "/settings/organization" },
      { label: "Defaults", icon: Sliders04, to: "/settings/defaults" },
      { label: "Members", icon: Users01, to: "/members" },
      { label: "Child organizations", icon: GitBranch01, to: "/settings/sub-organizations", managersOnly: true },
      { label: "Data", icon: Database01, to: "/settings/data" },
      { label: "Usage", icon: BarChart01, to: "/settings/usage", managersOnly: true },
      { label: "AI", icon: Stars01, to: "/settings/ai" },
      { label: "Learning platforms", icon: GraduationHat01, to: "/settings/lms", managersOnly: true },
      { label: "Audit log", icon: ClockRewind, to: "/settings/audit-log", managersOnly: true },
    ],
  },
  { label: "You", items: [{ label: "Account", icon: User01, to: "/settings/account" }] },
  { label: "Server", items: [{ label: "System", icon: Server01, to: "/settings/system" }] },
];

/** The one sidebar entry that opens the settings area. */
export const SETTINGS_ENTRY: NavItem = {
  label: "Settings",
  icon: Settings01,
  to: "/settings/organization",
  matches: ["/settings"],
};

/** The search page has no place in the sidebar (the field at the top leads there); the palette lists it. */
const SEARCH_ENTRY: NavItem = { label: "Search", icon: SearchLg, to: "/search" };

interface Role {
  canManage: boolean;
  canEdit: boolean;
}

function forRole(groups: NavGroup[], { canManage, canEdit }: Role): NavGroup[] {
  return groups
    .filter((group) => canEdit || group.editorsOnly !== true)
    .map((group) => ({ ...group, items: group.items.filter((item) => canManage || item.managersOnly !== true) }))
    .filter((group) => group.items.length > 0);
}

/** The sidebar's navigation for a role. */
export function sidebarGroupsFor(role: Role): NavGroup[] {
  return forRole(NAV_GROUPS, role);
}

/** Whether `pathname` belongs to the settings area, members and all. */
export function isSettingsPath(pathname: string): boolean {
  return (
    pathname.startsWith("/settings") ||
    SETTINGS_GROUPS.some((group) => group.items.some((item) => isNavItemActive(pathname, item)))
  );
}

/** The settings navigation for a role. */
export function settingsGroupsFor(role: Role): NavGroup[] {
  return forRole(SETTINGS_GROUPS, role);
}

/**
 * Every destination for a role, as the command palette lists them: one "Go to" list until something is typed,
 * then under the headings of the sidebars.
 */
export function navGroupsFor(role: Role, searching: boolean): NavGroup[] {
  const [home, ...sections] = sidebarGroupsFor(role);
  const groups: NavGroup[] = [
    { label: "Go to", items: [...(home?.items ?? []), SEARCH_ENTRY] },
    ...sections,
    { label: "Settings", items: settingsGroupsFor(role).flatMap((group) => group.items) },
  ];
  return searching ? groups : [{ label: "Go to", items: groups.flatMap((group) => group.items) }];
}
