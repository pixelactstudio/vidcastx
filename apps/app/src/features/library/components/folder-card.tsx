import { Link } from "@tanstack/react-router";
import { Folder as FolderIcon, Pin } from "lucide-react";

import type { FolderSummary } from "#app/features/library/types";
import { FolderActionsMenu } from "#app/features/library/components/folder-actions-menu";
import { folderCounts } from "#app/features/library/utils/browse";

/** A folder in its color, with how much it holds; the whole card opens it. */
export function FolderCard({ folder }: { folder: FolderSummary }) {
  return (
    <div className="bg-card hover:border-input hover:bg-secondary relative flex items-center gap-3 rounded-lg border p-3 shadow-xs transition-colors">
      <span
        aria-hidden
        className="bg-background flex size-10 shrink-0 items-center justify-center rounded-md border shadow-xs"
        style={{ color: folder.color }}
      >
        <FolderIcon className="size-5" />
      </span>
      <Link
        to="/library"
        search={{ folder: folder.id }}
        className="focus-visible:after:ring-ring/40 min-w-0 flex-1 outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-4"
      >
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          <span className="truncate">{folder.name}</span>
          {folder.pinned ? <Pin className="text-quaternary size-3 shrink-0" aria-label="Pinned" /> : null}
        </p>
        <p className="text-muted-foreground truncate text-xs">{folderCounts(folder)}</p>
      </Link>
      <FolderActionsMenu folder={folder} className="relative z-10 -mr-1" />
    </div>
  );
}
