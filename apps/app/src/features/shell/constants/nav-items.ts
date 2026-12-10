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
  {
    label: "Settings",
    items: [
      { label: "Organization", icon: Building2, to: "/settings/organization" },
      { label: "Defaults", icon: SlidersHorizontal, to: "/settings/defaults" },
      { label: "Data", icon: Database, to: "/settings/data" },
      { label: "Usage", icon: Gauge, to: "/settings/usage", managersOnly: true },
      { label: "AI", icon: Sparkles, to: "/settings/ai" },
      { label: "Members", icon: Users, to: "/members" },
      { label: "Child organizations", icon: Network, to: "/settings/sub-organizations", managersOnly: true },
      { label: "Audit log", icon: ScrollText, to: "/settings/audit-log", managersOnly: true },
      { label: "Learning platforms", icon: GraduationCap, to: "/settings/lms", managersOnly: true },
      { label: "Account", icon: UserRound, to: "/settings/account" },
      { label: "System", icon: Activity, to: "/settings/system" },
    ],
  },
];

/** The navigation for a role: entries for owners and admins left out for everyone else. */
export function navGroupsFor(canManage: boolean): NavGroup[] {
  return NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => canManage || item.managersOnly !== true),
  }));
}
