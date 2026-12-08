import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Folder as FolderIcon, MoreHorizontal, Pencil, Trash2 } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";

import type { FolderSummary } from "#app/features/library/types";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { useDeleteFolder, useRenameFolder } from "#app/features/library/api/folder-mutations";
import { FolderNameDialog } from "#app/features/library/components/folder-name-dialog";
import { useCanManage } from "#app/features/organizations";

function countLabel(count: number, noun: string): string {
  return `${String(count)} ${noun}${count === 1 ? "" : "s"}`;
}

export function FolderCard({ folder }: { folder: FolderSummary }) {
  const canManage = useCanManage();
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const rename = useRenameFolder(folder.id);
  const remove = useDeleteFolder(folder.id);

  return (
    <div className="hover:bg-muted/50 relative flex items-center gap-3 border p-3">
      <FolderIcon className="text-muted-foreground size-5 shrink-0" />
      <Link to="/library" search={{ folder: folder.id }} className="min-w-0 flex-1 after:absolute after:inset-0">
        <p className="truncate text-xs font-medium">{folder.name}</p>
        <p className="text-muted-foreground text-[11px]">
          {countLabel(folder.videoCount, "video")} · {countLabel(folder.subfolderCount, "folder")}
        </p>
      </Link>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              className="relative z-10"
              aria-label={`Actions for ${folder.name}`}
            />
          }
        >
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-40">
          <DropdownMenuItem
            onClick={() => {
              setRenaming(true);
            }}
          >
            <Pencil />
            Rename
          </DropdownMenuItem>
          {canManage ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onClick={() => {
                  setDeleting(true);
                }}
              >
                <Trash2 />
                Delete folder
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      <FolderNameDialog
        open={renaming}
        onOpenChange={setRenaming}
        title="Rename folder"
        initialName={folder.name}
        submitLabel="Rename"
        onSubmit={(name) => rename.mutateAsync(name)}
      />
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Delete "${folder.name}"?`}
        description="Its subfolders are deleted too. Videos inside move back to the library root."
        confirmLabel="Delete folder"
        destructive
        pending={remove.isPending}
        onConfirm={() => {
          remove.mutate(undefined, {
            onSuccess: () => {
              setDeleting(false);
            },
          });
        }}
      />
    </div>
  );
}
