import { Link } from "@tanstack/react-router";
import { Pin01 } from "@untitledui/icons";

import type { FolderSummary } from "#app/features/library/types";
import { FolderGlyph } from "#app/components/folder";
import { FolderActionsMenu } from "#app/features/library/components/folder-actions-menu";
import { folderCounts } from "#app/features/library/utils/browse";

/** A folder in its color, with how much it holds; the whole card opens it. */
export function FolderCard({ folder }: { folder: FolderSummary }) {
  return (
    <div className="bg-background border-border hover:bg-accent relative flex items-center gap-2 rounded-xl border py-3 pr-2 pl-4 transition-colors">
      <FolderGlyph color={folder.color} />
      <Link
        to="/library"
        search={{ folder: folder.id }}
        className="focus-visible:after:ring-ring min-w-0 flex-1 outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2"
      >
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          <span className="truncate">{folder.name}</span>
          {folder.pinned ? <Pin01 className="text-quaternary size-3.5 shrink-0" aria-label="Pinned" /> : null}
        </p>
        <p className="text-muted-foreground truncate text-sm">{folderCounts(folder)}</p>
      </Link>
      <FolderActionsMenu folder={folder} className="relative z-10" />
    </div>
  );
}
