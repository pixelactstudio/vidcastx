import { BookOpen, Search } from "lucide-react";

import { buttonVariants } from "@vidcastx/ui/components/button";
import { Kbd } from "@vidcastx/ui/components/kbd";
import { Separator } from "@vidcastx/ui/components/separator";
import { SidebarTrigger } from "@vidcastx/ui/components/sidebar";

import { env } from "#app/env";
import { useCanEdit } from "#app/features/organizations";
import { NewMenu } from "#app/features/shell/components/new-menu";
import { useCreateActions } from "#app/features/shell/hooks/use-create-actions";
import { usePaletteShortcutLabel } from "#app/features/shell/hooks/use-palette-shortcut-label";

/** The bar above every signed-in screen: the sidebar toggle, the command palette and the "New" menu. */
export function AppTopbar() {
  const actions = useCreateActions();
  const shortcut = usePaletteShortcutLabel();
  const docsUrl = env.VITE_DOCS_URL;
  // Viewers only watch (MKT-16): no uploads, folders or streams to create.
  const canEdit = useCanEdit();

  return (
    <header className="bg-background/90 sticky top-0 z-20 flex h-12 shrink-0 items-center gap-2 border-b px-3 backdrop-blur md:px-6">
      <SidebarTrigger className="-ml-1" />
      <Separator orientation="vertical" className="data-vertical:h-4 data-vertical:self-center" />
      <button
        type="button"
        onClick={actions.openCommandPalette}
        className="border-input bg-muted/30 text-muted-foreground hover:bg-muted/60 hover:text-foreground focus-visible:ring-ring/50 flex h-8 w-full max-w-72 min-w-0 items-center gap-2 border px-2.5 text-xs transition-colors outline-none focus-visible:ring-1 md:max-w-sm"
      >
        <Search className="size-3.5 shrink-0" />
        <span className="flex-1 truncate text-left">Search or jump to…</span>
        <Kbd className="hidden sm:inline-flex">{shortcut}</Kbd>
      </button>
      <div className="ml-auto flex items-center gap-1.5">
        {docsUrl ? (
          <a
            href={docsUrl}
            target="_blank"
            rel="noreferrer"
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            <BookOpen />
            <span className="hidden sm:inline">Docs</span>
          </a>
        ) : null}
        {canEdit ? <NewMenu actions={actions} /> : null}
      </div>
    </header>
  );
}
