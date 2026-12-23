import { useState } from "react";
import { DotsVertical, Edit02, FolderDownload, Pin01, Pin02, Settings01, Trash01 } from "@untitledui/icons";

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
import { folderDeleteMessage } from "#app/features/library/utils/browse";
import { useCanManage } from "#app/features/organizations";

type FolderDialog = "rename" | "settings" | "move" | "delete" | null;

interface FolderActionsMenuProps {
  folder: FolderSummary;
  /** The folder that holds this one; `null` at the top. */
  parentName: string | null;
  className?: string;
}

/** Everything that can be done to a folder: pin, settings, move, rename and (owners and admins) delete. */
export function FolderActionsMenu({ folder, parentName, className }: FolderActionsMenuProps) {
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
            <Button variant="ghost" size="icon-xs" className={className} aria-label={`Actions for ${folder.name}`} />
          }
        >
          <DotsVertical />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            onClick={() => {
              pin.mutate({ pinned: !folder.pinned });
            }}
          >
            {folder.pinned ? <Pin02 /> : <Pin01 />}
            {folder.pinned ? "Unpin" : "Pin to the top"}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={openDialog("settings")}>
            <Settings01 />
            Settings
          </DropdownMenuItem>
          <DropdownMenuItem onClick={openDialog("rename")}>
            <Edit02 />
            Rename
          </DropdownMenuItem>
          <DropdownMenuItem onClick={openDialog("move")}>
            <FolderDownload />
            Move to folder
          </DropdownMenuItem>
          {canManage ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={openDialog("delete")}>
                <Trash01 />
                Delete folder
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      <FolderNameDialog
        {...dialogProps("rename")}
        title="Rename folder"
        initialName={folder.name}
        submitLabel="Rename"
        onSubmit={(name) => rename.mutateAsync(name)}
      />
      <FolderSettingsDialog {...dialogProps("settings")} folderId={folder.id} />
      <MoveDialog
        {...dialogProps("move")}
        title="Move folder"
        description={`Open the folder “${folder.name}” should go into.`}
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
        title={`Delete “${folder.name}”?`}
        description={folderDeleteMessage(folder, parentName)}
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
