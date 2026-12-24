import { Link } from "@tanstack/react-router";
import { Pin01 } from "@untitledui/icons";

import type { FolderSummary } from "#app/features/library/types";
import { FolderGlyph } from "#app/components/folder";
import { FolderActionsMenu } from "#app/features/library/components/folder-actions-menu";
import { folderCounts } from "#app/features/library/utils/browse";

interface FolderCardProps {
  folder: FolderSummary;
  /** The folder on screen, which holds this one; `null` at the top. */
  parentName: string | null;
  canEdit: boolean;
}

/** A folder in its color, with how much it holds; the whole card opens it. */
export function FolderCard({ folder, parentName, canEdit }: FolderCardProps) {
  return (
    <div className="bg-background border-border hover:bg-accent relative flex min-w-0 items-center gap-3 rounded-md border py-2 pr-2 pl-4 transition-colors max-md:gap-2 max-md:pr-1 max-md:pl-3">
      <FolderGlyph color={folder.color} />
      <Link
        to="/library"
        search={{ folder: folder.id }}
        className="focus-visible:after:ring-ring flex min-h-11.5 min-w-0 flex-1 flex-col justify-center outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:ring-2"
      >
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          <span className="truncate max-md:line-clamp-2 max-md:whitespace-normal">{folder.name}</span>
          {folder.pinned ? <Pin01 className="text-icon size-3 shrink-0" aria-label="Pinned" /> : null}
        </p>
        <p className="text-muted-foreground truncate text-sm tabular-nums max-md:text-xs">{folderCounts(folder)}</p>
      </Link>
      {canEdit ? <FolderActionsMenu folder={folder} parentName={parentName} className="relative z-10" /> : null}
    </div>
  );
}
