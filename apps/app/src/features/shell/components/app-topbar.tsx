import { Fragment } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { ChevronRight, CircleHelp, Search } from "lucide-react";

import { buttonVariants } from "@vidcastx/ui/components/button";
import { Kbd } from "@vidcastx/ui/components/kbd";
import { SidebarTrigger } from "@vidcastx/ui/components/sidebar";
import { cn } from "@vidcastx/ui/lib/utils";

import type { Crumb } from "#app/features/shell/utils/breadcrumbs";
import type { PageCrumb } from "#app/lib/page-crumbs";
import { env } from "#app/env";
import { useActiveOrg, useCanEdit } from "#app/features/organizations";
import { NewMenu } from "#app/features/shell/components/new-menu";
import { useCreateActions } from "#app/features/shell/hooks/use-create-actions";
import { usePaletteShortcutLabel } from "#app/features/shell/hooks/use-palette-shortcut-label";
import { breadcrumbsFor } from "#app/features/shell/utils/breadcrumbs";
import { useCurrentPageCrumbs } from "#app/lib/page-crumbs";

function CrumbLink({ crumb }: { crumb: Crumb | PageCrumb }) {
  const className = "text-muted-foreground hover:text-foreground truncate";
  if ("folder" in crumb) {
    return (
      <Link to="/library" search={{ folder: crumb.folder }} className={className}>
        {crumb.label}
      </Link>
    );
  }
  return (
    <Link to={crumb.to} className={className}>
      {crumb.label}
    </Link>
  );
}

function Breadcrumbs() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { name } = useActiveOrg();
  const pageCrumbs = useCurrentPageCrumbs();
  const crumbs: readonly (Crumb | PageCrumb)[] = pageCrumbs.length > 0 ? pageCrumbs : breadcrumbsFor(pathname, name);

  return (
    <nav aria-label="Breadcrumb" className="flex min-w-0 flex-1 items-center gap-1.5 text-sm font-medium">
      {crumbs.map((crumb, index) => {
        const last = index === crumbs.length - 1;
        return (
          <Fragment key={`${String(index)}:${crumb.label}`}>
            {index > 0 ? <ChevronRight aria-hidden className="text-quaternary size-4 shrink-0" /> : null}
            {crumb.to && !last ? (
              <CrumbLink crumb={crumb} />
            ) : (
              <span
                className={cn("truncate", last ? "text-foreground" : "text-muted-foreground")}
                aria-current={last ? "page" : undefined}
              >
                {crumb.label}
              </span>
            )}
          </Fragment>
        );
      })}
    </nav>
  );
}

/** The bar at the top of the sheet: where you are, search, help and the "New" menu. */
export function AppTopbar() {
  const actions = useCreateActions();
  const shortcut = usePaletteShortcutLabel();
  const docsUrl = env.VITE_DOCS_URL;
  // Viewers only watch (MKT-16): no uploads, folders or streams to create.
  const canEdit = useCanEdit();

  return (
    <header className="bg-background/95 sticky top-0 z-20 flex h-14 shrink-0 items-center gap-3 border-b pr-4 pl-4 backdrop-blur md:rounded-t-xl md:pl-6">
      <SidebarTrigger className="text-quaternary -ml-1 md:hidden" />
      <Breadcrumbs />
      <button
        type="button"
        onClick={actions.openCommandPalette}
        aria-label="Search videos and transcripts"
        className="border-input bg-background text-placeholder hover:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/20 flex h-9 w-9 shrink-0 items-center justify-center gap-2 rounded-md border shadow-xs transition-colors outline-none focus-visible:ring-4 sm:w-56 sm:justify-start sm:pr-1.5 sm:pl-2.5 lg:w-70"
      >
        <Search className="size-4 shrink-0" />
        <span className="hidden flex-1 truncate text-left text-sm sm:inline">Search videos and transcripts…</span>
        <Kbd className="hidden sm:inline-flex">{shortcut}</Kbd>
      </button>
      {docsUrl ? (
        <a
          href={docsUrl}
          target="_blank"
          rel="noreferrer"
          aria-label="Help and documentation"
          className={cn(buttonVariants({ variant: "ghost", size: "icon-sm" }), "text-quaternary")}
        >
          <CircleHelp />
        </a>
      ) : null}
      {canEdit ? <NewMenu actions={actions} /> : null}
    </header>
  );
}
