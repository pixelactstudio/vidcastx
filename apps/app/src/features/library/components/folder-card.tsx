import { Link } from "@tanstack/react-router";
import { Folder as FolderIcon, Pin } from "lucide-react";

import type { FolderSummary } from "#app/features/library/types";
import { FolderActionsMenu } from "#app/features/library/components/folder-actions-menu";
import { countLabel } from "#app/features/library/utils/browse";

/** A folder in its color, with how much it holds; the whole card opens it. */
export function FolderCard({ folder }: { folder: FolderSummary }) {
  return (
    <div className="bg-card hover:border-foreground/25 relative flex items-center gap-3 border p-3 transition-colors rounded-lg">
      <span
        aria-hidden
        className="flex size-9 shrink-0 items-center justify-center"
        style={{ backgroundColor: `${folder.color}1f`, color: folder.color }}
      >
        <FolderIcon className="size-4" fill="currentColor" fillOpacity={0.25} />
      </span>
      <Link to="/library" search={{ folder: folder.id }} className="min-w-0 flex-1 after:absolute after:inset-0">
        <p className="flex items-center gap-1.5 text-sm font-medium">
          <span className="truncate">{folder.name}</span>
          {folder.pinned ? <Pin className="text-muted-foreground size-3 shrink-0" aria-label="Pinned" /> : null}
        </p>
        <p className="text-muted-foreground text-xs">
          {countLabel(folder.videoCount, "video")} · {countLabel(folder.subfolderCount, "folder")}
        </p>
      </Link>
      <FolderActionsMenu folder={folder} className="relative z-10" />
    </div>
  );
}
