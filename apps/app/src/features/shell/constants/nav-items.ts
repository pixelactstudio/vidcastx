import type { LinkProps } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";
import { Code2, Library, Search, Trash2, Users } from "lucide-react";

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
    ],
  },
  {
    label: "Developers",
    items: [
      { label: "API keys", icon: Code2, to: null },
      { label: "Webhooks", icon: Code2, to: null },
    ],
  },
  {
    label: "Organization",
    items: [{ label: "Members", icon: Users, to: null }],
  },
];
