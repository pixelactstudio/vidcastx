import type { LinkProps } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";
import {
  Activity,
  Accessibility,
  Building2,
  ChartColumn,
  Clapperboard,
  CloudUpload,
  Database,
  FileKey,
  Gauge,
  GraduationCap,
  House,
  KeyRound,
  Library,
  Network,
  Radio,
  ScrollText,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  UserRound,
  Users,
  Webhook,
  Flag,
  ListVideo,
  Settings,
} from "lucide-react";

export type NavTarget = Exclude<LinkProps["to"], undefined>;

export interface NavItem {
  label: string;
  icon: LucideIcon;
  to: NavTarget;
  /** Other paths that count as this entry, e.g. `/live` for a live stream's own page. */
  matches?: readonly string[];
  /** Shown to owners and admins only; the page and the API refuse everyone else. */
  managersOnly?: boolean;
}

export interface NavGroup {
  /** `null` for the top group, which has no heading. */
  label: string | null;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: null,
    items: [
      { label: "Home", icon: House, to: "/home" },
      { label: "Search", icon: Search, to: "/search" },
    ],
  },
  {
    label: "Media",
    items: [
      { label: "Library", icon: Library, to: "/library" },
      { label: "All videos", icon: Clapperboard, to: "/videos" },
      { label: "Playlists", icon: ListVideo, to: "/playlists" },
      { label: "Live streams", icon: Radio, to: "/live/streams", matches: ["/live"] },
      { label: "Analytics", icon: ChartColumn, to: "/analytics" },
      { label: "Trash", icon: Trash2, to: "/trash" },
    ],
  },
  {
    label: "Compliance",
    items: [
      { label: "Accessibility", icon: Accessibility, to: "/accessibility" },
      { label: "Reports", icon: Flag, to: "/reports" },
    ],
  },
  {
    label: "Developers",
    items: [
      { label: "API keys", icon: KeyRound, to: "/developers/api-keys" },
      { label: "Signing keys", icon: FileKey, to: "/developers/signing-keys" },
      { label: "Webhooks", icon: Webhook, to: "/developers/webhooks" },
      { label: "Direct uploads", icon: CloudUpload, to: "/developers/uploads" },
    ],
  },
];

/** Settings has one sidebar entry and its own grouped navigation: organization, data and AI, security, personal, server. */
export const SETTINGS_GROUPS: NavGroup[] = [
  {
    label: "Organization",
    items: [
      { label: "General", icon: Building2, to: "/settings/organization" },
      { label: "Defaults", icon: SlidersHorizontal, to: "/settings/defaults" },
      { label: "Members", icon: Users, to: "/members" },
      { label: "Child organizations", icon: Network, to: "/settings/sub-organizations", managersOnly: true },
      { label: "Learning platforms", icon: GraduationCap, to: "/settings/lms", managersOnly: true },
    ],
  },
  {
    label: "Data & AI",
    items: [
      { label: "Data", icon: Database, to: "/settings/data" },
      { label: "Usage", icon: Gauge, to: "/settings/usage", managersOnly: true },
      { label: "AI", icon: Sparkles, to: "/settings/ai" },
    ],
  },
  {
    label: "Security",
    items: [{ label: "Audit log", icon: ScrollText, to: "/settings/audit-log", managersOnly: true }],
  },
  {
    label: "Personal",
    items: [{ label: "Account", icon: UserRound, to: "/settings/account" }],
  },
  {
    label: "Server",
    items: [{ label: "System", icon: Activity, to: "/settings/system" }],
  },
];

/** The one sidebar entry that opens the settings area. */
export const SETTINGS_ENTRY: NavItem = {
  label: "Settings",
  icon: Settings,
  to: "/settings/organization",
  matches: ["/settings"],
};

function forRole(groups: NavGroup[], canManage: boolean): NavGroup[] {
  return groups
    .map((group) => ({ ...group, items: group.items.filter((item) => canManage || item.managersOnly !== true) }))
    .filter((group) => group.items.length > 0);
}

/** The sidebar's navigation for a role: entries for owners and admins left out for everyone else. */
export function sidebarGroupsFor(canManage: boolean): NavGroup[] {
  return forRole(NAV_GROUPS, canManage);
}

/** The settings navigation for a role. */
export function settingsGroupsFor(canManage: boolean): NavGroup[] {
  return forRole(SETTINGS_GROUPS, canManage);
}

/** Every destination for a role, settings included under one "Settings" heading: what the command palette lists. */
export function navGroupsFor(canManage: boolean): NavGroup[] {
  return [
    ...sidebarGroupsFor(canManage),
    { label: "Settings", items: settingsGroupsFor(canManage).flatMap((group) => group.items) },
  ];
}
