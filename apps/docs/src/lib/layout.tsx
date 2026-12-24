import type { DocsLayoutProps } from "fumadocs-ui/layouts/docs";
import type { BaseLayoutProps, LayoutTab } from "fumadocs-ui/layouts/shared";
import type { ComponentType, SVGProps } from "react";
import { BookOpen01, Brackets, Compass, GitPullRequest, LayersThree01, Server01 } from "@untitledui/icons";

import { BrandMark } from "#docs/components/brand-mark";
import { GITHUB_URL } from "#docs/lib/shared";

export function baseOptions(): BaseLayoutProps {
  return {
    nav: { title: <BrandMark docs />, url: "/" },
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

/** Each root folder of the content is a part of the docs; this gives each one its icon, by the start of its URL. */
const PART_ICONS: [prefix: string, icon: ComponentType<SVGProps<SVGSVGElement>>][] = [
  ["/docs/self-hosting", Server01],
  ["/docs/api-reference", Brackets],
  ["/docs/guides", Compass],
  ["/docs/architecture", LayersThree01],
  ["/docs/contributing", GitPullRequest],
  ["/docs", BookOpen01],
];

/** The icon of the part a page belongs to. */
export function partIcon(url: string): ComponentType<SVGProps<SVGSVGElement>> {
  const part = PART_ICONS.find(
    ([prefix]) => url === prefix || url.startsWith(`${prefix}/`) || url.startsWith(`${prefix}#`),
  );
  return part?.[1] ?? BookOpen01;
}

/** The tab bar shows a tab's title only, so the icon goes in front of it there. */
function withIcon(tab: LayoutTab): LayoutTab {
  const Icon = partIcon(tab.url);
  return {
    ...tab,
    title: (
      <span className="inline-flex items-center gap-2">
        <Icon className="size-4" aria-hidden />
        {tab.title}
      </span>
    ),
  };
}

export function docsOptions(): Omit<DocsLayoutProps, "tree"> {
  return {
    ...baseOptions(),
    tabMode: "top",
    tabs: { transform: (tab) => withIcon(tab) },
  };
}
