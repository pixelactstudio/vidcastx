import type { ReactNode } from "react";
import { useState } from "react";
import { useRouterState } from "@tanstack/react-router";

import { Sheet, SheetContent, SheetTitle } from "@vidcastx/ui/components/sheet";

import type { SidebarProps } from "#app/features/shell/components/app-sidebar";
import { InAppShellContext } from "#app/lib/in-app-shell";

/**
 * The layout of a signed-in screen: the sidebar from 1024px, a rail of icons from 768px that opens the full
 * sidebar over the page, and on a phone the sidebar from the left behind the top bar's menu button.
 */
export function ShellFrame({
  sidebar,
  topbar,
  children,
}: {
  sidebar: (props: SidebarProps) => ReactNode;
  topbar: (openNav: () => void) => ReactNode;
  children: ReactNode;
}) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  // The sheet belongs to the page it was opened on, so going anywhere closes it.
  const [openedAt, setOpenedAt] = useState<string | null>(null);

  function openNav() {
    setOpenedAt(pathname);
  }

  return (
    <div className="bg-background flex min-h-svh w-full">
      <div className="sticky top-0 hidden h-svh shrink-0 md:block lg:hidden">
        {sidebar({ rail: true, onExpand: openNav })}
      </div>
      <div className="sticky top-0 hidden h-svh shrink-0 lg:block">{sidebar({})}</div>
      <Sheet
        open={openedAt === pathname}
        onOpenChange={(open) => {
          setOpenedAt(open ? pathname : null);
        }}
      >
        <SheetContent side="left" showCloseButton={false}>
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          {/* A link to the page on screen changes no path, so a click on any link closes the sheet too. */}
          {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- the links themselves take the keyboard */}
          <div
            className="min-h-0 flex-1 *:w-full *:border-r-0"
            onClick={(event) => {
              if (event.target instanceof Element && event.target.closest("a")) setOpenedAt(null);
            }}
          >
            {sidebar({ phone: true })}
          </div>
        </SheetContent>
      </Sheet>
      <div className="flex min-w-0 flex-1 flex-col">
        {topbar(openNav)}
        <main className="mx-auto flex w-full max-w-360 flex-1 flex-col gap-6 px-4 pt-5 pb-10 md:px-6 md:pt-6 md:pb-12 lg:gap-8 lg:px-8">
          <InAppShellContext value>{children}</InAppShellContext>
        </main>
      </div>
    </div>
  );
}
