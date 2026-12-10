import type { LinkProps } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";
import {
  Accessibility,
  Building2,
  Clapperboard,
  FileKey,
  House,
  KeyRound,
  Library,
  Radio,
  Search,
  SlidersHorizontal,
  Trash2,
  UserRound,
  Users,
  Webhook,
  CloudUpload,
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
      { label: "Members", icon: Users, to: "/members" },
      { label: "Account", icon: UserRound, to: "/settings/account" },
    ],
  },
];
