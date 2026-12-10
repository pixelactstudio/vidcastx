import type { ComponentType, SVGProps } from "react";
import type { DocsLayoutProps } from "fumadocs-ui/layouts/docs";
import type { BaseLayoutProps, LayoutTab } from "fumadocs-ui/layouts/shared";

import { BrandMark } from "#docs/components/brand-mark";
import {
  BookIcon,
  BracesIcon,
  CompassIcon,
  GitPullRequestIcon,
  LayersIcon,
  ServerIcon,
} from "#docs/components/icons";
import { GITHUB_URL } from "#docs/lib/shared";

export function baseOptions(): BaseLayoutProps {
  return {
    nav: { title: <BrandMark />, url: "/" },
    githubUrl: GITHUB_URL,
  };
}

/** The home page's top bar links into each part of the docs. */
export function homeOptions(): BaseLayoutProps {
  return {
    ...baseOptions(),
    links: [
      { text: "Documentation", url: "/docs", active: "nested-url" },
      { text: "Self-hosting", url: "/docs/self-hosting", active: "nested-url" },
      { text: "API reference", url: "/docs/api-reference", active: "nested-url" },
      { text: "Guides", url: "/docs/guides", active: "nested-url" },
    ],
  };
}

/** Each root folder of the content is a tab; this gives each one its icon, by the start of its URL. */
const TAB_ICONS: [prefix: string, icon: ComponentType<SVGProps<SVGSVGElement>>][] = [
  ["/docs/self-hosting", ServerIcon],
  ["/docs/api-reference", BracesIcon],
  ["/docs/guides", CompassIcon],
  ["/docs/architecture", LayersIcon],
  ["/docs/contributing", GitPullRequestIcon],
  ["/docs", BookIcon],
];

function withIcon(tab: LayoutTab): LayoutTab {
  const Icon = TAB_ICONS.find(([prefix]) => tab.url === prefix || tab.url.startsWith(`${prefix}/`))?.[1];
  return Icon ? { ...tab, icon: <Icon className="size-4" /> } : tab;
}

export function docsOptions(): Omit<DocsLayoutProps, "tree"> {
  return {
    ...baseOptions(),
    tabMode: "top",
    tabs: { transform: (tab) => withIcon(tab) },
  };
}
