import { useState } from "react";
import { FolderInput, MoreHorizontal, Pencil, Pin, PinOff, Settings2, Trash2 } from "lucide-react";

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
import { useDeleteFolder, useRenameFolder, useUpdateFolder } from "#app/features/library/api/folder-mutations";
import { FolderNameDialog } from "#app/features/library/components/folder-name-dialog";
import { FolderSettingsDialog } from "#app/features/library/components/folder-settings-dialog";
import { MoveDialog } from "#app/features/library/components/move-dialog";
import { useCanManage } from "#app/features/organizations";

type FolderDialog = "rename" | "settings" | "move" | "delete" | null;

/** Everything that can be done to a folder: pin, settings, move, rename and (owners and admins) delete. */
export function FolderActionsMenu({ folder, className }: { folder: FolderSummary; className?: string }) {
  const canManage = useCanManage();
  const [dialog, setDialog] = useState<FolderDialog>(null);
  const rename = useRenameFolder(folder.id);
  const remove = useDeleteFolder(folder.id);
  const pin = useUpdateFolder(folder.id, folder.pinned ? "Folder unpinned" : "Folder pinned");
  const move = useUpdateFolder(folder.id, "Folder moved");
  const openDialog = (next: FolderDialog) => () => {
    setDialog(next);
  };
  const dialogProps = (name: Exclude<FolderDialog, null>) => ({
    open: dialog === name,
    onOpenChange: (open: boolean) => {
      setDialog(open ? name : null);
    },
  });

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button variant="ghost" size="icon-sm" className={className} aria-label={`Actions for ${folder.name}`} />
          }
        >
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
          <DropdownMenuItem
            onClick={() => {
              pin.mutate({ pinned: !folder.pinned });
            }}
          >
            {folder.pinned ? <PinOff /> : <Pin />}
            {folder.pinned ? "Unpin" : "Pin to the top"}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={openDialog("settings")}>
            <Settings2 />
            Settings
          </DropdownMenuItem>
          <DropdownMenuItem onClick={openDialog("rename")}>
            <Pencil />
            Rename
          </DropdownMenuItem>
          <DropdownMenuItem onClick={openDialog("move")}>
            <FolderInput />
            Move to folder
          </DropdownMenuItem>
          {canManage ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={openDialog("delete")}>
                <Trash2 />
                Delete folder
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      <FolderNameDialog
        {...dialogProps("rename")}
        icon={Pencil}
        title="Rename folder"
        initialName={folder.name}
        submitLabel="Rename"
        onSubmit={(name) => rename.mutateAsync(name)}
      />
      <FolderSettingsDialog {...dialogProps("settings")} folderId={folder.id} />
      <MoveDialog
        {...dialogProps("move")}
        title="Move folder"
        description={`Open the folder "${folder.name}" should go in, then choose Move here.`}
        currentFolderId={folder.parentId}
        disabledId={folder.id}
        pending={move.isPending}
        onMove={(parentId) => {
          move.mutate(
            { parentId },
            {
              onSuccess: () => {
                setDialog(null);
              },
            },
          );
        }}
      />
      <ConfirmDialog
        {...dialogProps("delete")}
        title={`Delete "${folder.name}"?`}
        description={`Its folders and videos are kept and move to ${folder.parentId ? "the folder it is in" : "the top of the library"}. Videos are not deleted.`}
        confirmLabel="Delete folder"
        destructive
        pending={remove.isPending}
        onConfirm={() => {
          remove.mutate(undefined, {
            onSuccess: () => {
              setDialog(null);
            },
          });
        }}
      />
    </>
  );
}
