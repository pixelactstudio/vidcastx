import type { ReactNode, Ref } from "react";
import { Fragment } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronRight, Folder, Rows01, Signal01 } from "@untitledui/icons";

import { cn } from "@vidcastx/ui/lib/utils";

import type { PageCrumb } from "#app/lib/page-crumbs";
import { usePageCrumbs } from "#app/lib/page-crumbs";

const SECTION_ICONS = { "/library": Folder, "/playlists": Rows01, "/live/streams": Signal01 } as const;

/** The way back a crumb stands for. Spreads the rest, so it can be a button's `render` element. */
export function CrumbLink({
  crumb,
  children,
  ...props
}: {
  crumb: PageCrumb & { to: NonNullable<PageCrumb["to"]> };
  children?: ReactNode;
  className?: string;
  ref?: Ref<HTMLAnchorElement>;
  "aria-label"?: string;
}) {
  if (crumb.folder !== undefined) {
    return (
      <Link to="/library" search={{ folder: crumb.folder }} {...props}>
        {children}
      </Link>
    );
  }
  if (crumb.liveStream !== undefined) {
    return (
      <Link to="/live/$liveStreamId" params={{ liveStreamId: crumb.liveStream }} {...props}>
        {children}
      </Link>
    );
  }
  return (
    <Link to={crumb.to} {...props}>
      {children}
    </Link>
  );
}

function hasTarget(crumb: PageCrumb): crumb is PageCrumb & { to: NonNullable<PageCrumb["to"]> } {
  return crumb.to !== undefined;
}

/** The last crumb that leads somewhere: where the phone's back arrow goes. */
export function backCrumb(crumbs: readonly PageCrumb[]) {
  return crumbs.findLast(hasTarget);
}

/**
 * The trail above a detail page's title. The page itself is not in it: its title is right below. On a phone the
 * top bar shows the way back instead, from the same crumbs.
 */
export function Breadcrumbs({ items, className }: { items: readonly PageCrumb[]; className?: string }) {
  usePageCrumbs(items);
  const links = items.filter(hasTarget);
  const [first] = links;
  if (!first) return null;
  const Icon = SECTION_ICONS[first.to];

  return (
    <nav aria-label="Breadcrumb" className={cn("max-md:hidden", className)}>
      <ol className="text-muted-foreground flex min-w-0 items-center gap-2 text-sm font-medium">
        {links.map((crumb, index) => (
          <Fragment key={`${String(index)}:${crumb.label}`}>
            {index > 0 ? (
              <li aria-hidden className="shrink-0">
                <ChevronRight className="text-icon size-4" />
              </li>
            ) : null}
            <li className="flex min-w-0 items-center gap-2">
              {index === 0 ? <Icon className="text-icon size-4 shrink-0" /> : null}
              <CrumbLink crumb={crumb} className="hover:text-foreground truncate rounded-xs">
                {crumb.label}
              </CrumbLink>
            </li>
          </Fragment>
        ))}
      </ol>
    </nav>
  );
}
