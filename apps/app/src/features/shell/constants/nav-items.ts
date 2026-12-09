import type { LinkProps } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";
import { KeyRound, Library, Radio, Search, Trash2, Users, Webhook } from "lucide-react";

export interface NavItem {
  label: string;
  icon: LucideIcon;
  /** The route to open. `null` marks a screen that is not built yet. */
  to: Exclude<LinkProps["to"], undefined> | null;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Media",
    items: [
      { label: "Library", icon: Library, to: "/library" },
      { label: "Trash", icon: Trash2, to: "/trash" },
      { label: "Search", icon: Search, to: "/search" },
      { label: "Live streams", icon: Radio, to: "/live/streams" },
    ],
  },
  {
    label: "Developers",
    items: [
      { label: "API keys", icon: KeyRound, to: "/developers/api-keys" },
      { label: "Webhooks", icon: Webhook, to: "/developers/webhooks" },
    ],
  },
  {
    label: "Organization",
    items: [{ label: "Members", icon: Users, to: "/members" }],
  },
];
