import type { ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { ArrowLeft, ChevronDown, Menu02, Plus, SearchLg } from "@untitledui/icons";

import { Button, buttonVariants } from "@vidcastx/ui/components/button";
import { Kbd } from "@vidcastx/ui/components/kbd";

import type { CreateActions } from "#app/features/shell/context/create-actions-context";
import { BrandMark } from "#app/components/brand-mark";
import { CrumbLink } from "#app/components/breadcrumbs";
import { env } from "#app/env";
import { NewMenu } from "#app/features/shell/components/new-menu";
import { isSettingsPath } from "#app/features/shell/constants/nav-items";
import { usePaletteShortcutLabel } from "#app/features/shell/hooks/use-palette-shortcut-label";
import { useCurrentPageCrumbs, backCrumb } from "#app/lib/page-crumbs";

/** A settings page leads back to the list of them, and the list to the library. */
function settingsBack(pathname: string): ReturnType<typeof backCrumb> {
  if (pathname === "/settings") return { label: "Library", to: "/library" } as const;
  return isSettingsPath(pathname) ? ({ label: "Settings", to: "/settings" } as const) : undefined;
}

/** The start of the phone's top bar: the way back from a detail page, or the menu and the logo. */
function PhoneLead({ onOpenNav }: { onOpenNav: () => void }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const back = backCrumb(useCurrentPageCrumbs()) ?? settingsBack(pathname);
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2 md:hidden">
      {back ? (
        <>
          <CrumbLink
            crumb={back}
            aria-label={`Back to ${back.label}`}
            className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
          >
            <ArrowLeft className="size-5" />
          </CrumbLink>
          <span className="text-foreground truncate text-base font-semibold">{back.shortLabel ?? back.label}</span>
        </>
      ) : (
        <>
          <Button variant="ghost" size="icon-sm" aria-label="Open navigation" onClick={onOpenNav}>
            <Menu02 />
          </Button>
          <Link to="/home" aria-label={`${env.VITE_PRODUCT_NAME} home`} className="flex rounded-md">
            <BrandMark />
          </Link>
        </>
      )}
    </div>
  );
}

function SearchButton({ onClick }: { onClick: () => void }) {
  const shortcut = usePaletteShortcutLabel();
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Search or jump to…"
      className="text-icon focus-visible:ring-ring md:border-input md:bg-background md:text-placeholder md:hover:text-muted-foreground relative flex size-8 shrink-0 items-center justify-center rounded-sm outline-none focus-visible:ring-2 md:h-9 md:w-full md:max-w-100 md:justify-start md:gap-2 md:rounded-md md:border md:pr-2 md:pl-3 md:shadow-xs pointer-coarse:after:absolute pointer-coarse:after:-inset-1.5"
    >
      <SearchLg className="size-5 shrink-0 md:size-4" />
      <span className="hidden min-w-0 flex-1 truncate text-left text-sm md:block">Search or jump to…</span>
      <Kbd className="max-md:hidden">{shortcut}</Kbd>
    </button>
  );
}

/**
 * The bar over every page: search, the "New" menu and your account. `actions` is null where nothing can be
 * searched or created: the instance administrator's page and, for "New", a viewer.
 */
export function AppTopbar({
  actions,
  canEdit,
  onOpenNav,
  children,
}: {
  actions: CreateActions | null;
  canEdit: boolean;
  onOpenNav: () => void;
  /** The account menu. */
  children: ReactNode;
}) {
  return (
    <header className="bg-background border-border sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b pr-4 pl-2 md:h-16 md:gap-4 md:px-6 lg:px-8">
      <PhoneLead onOpenNav={onOpenNav} />
      {actions ? <SearchButton onClick={actions.openCommandPalette} /> : null}
      <div className="ml-auto flex shrink-0 items-center gap-2 md:gap-4">
        {actions && canEdit ? (
          <NewMenu
            actions={actions}
            trigger={
              <Button
                variant="outline"
                className="relative max-md:size-8 max-md:border-transparent max-md:bg-transparent max-md:px-0 max-md:shadow-none pointer-coarse:after:absolute pointer-coarse:after:-inset-1.5"
              >
                <Plus />
                <span className="max-md:sr-only">New</span>
                <ChevronDown className="max-md:hidden" />
              </Button>
            }
          />
        ) : null}
        {children}
      </div>
    </header>
  );
}
