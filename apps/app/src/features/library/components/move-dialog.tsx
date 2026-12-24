import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FolderPlus } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";
import { Spinner } from "@vidcastx/ui/components/spinner";

import { DialogCancel } from "#app/components/dialog-parts";
import { folderLevelQueryOptions } from "#app/features/library/api/library-queries";
import { FolderPicker } from "#app/features/library/components/folder-picker";
import { NewFolderDialog } from "#app/features/library/components/new-folder-dialog";
import { ROOT_LABEL } from "#app/features/library/utils/browse";
import { useActiveOrg } from "#app/features/organizations";

interface MoveDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  /** Where the picker starts: the folder the items are in now. */
  currentFolderId: string | null;
  /** A folder that cannot be opened, such as the folder being moved. */
  disabledId?: string | null;
  pending: boolean;
  onMove: (folderId: string | null) => void;
}

/** Pick a folder by opening it, then "Move to" it. */
export function MoveDialog({
  open,
  onOpenChange,
  title,
  description,
  currentFolderId,
  disabledId = null,
  pending,
  onMove,
}: MoveDialogProps) {
  const { id: orgId } = useActiveOrg();
  const [creating, setCreating] = useState(false);
  const [target, setTarget] = useState<string | null>(currentFolderId);
  // The picker asks for the same level, so naming the target costs no request.
  const level = useQuery({ ...folderLevelQueryOptions(orgId, target), enabled: open });
  const targetName = target === null ? ROOT_LABEL : (level.data?.ancestors.at(-1)?.name ?? "this folder");

  useEffect(() => {
    if (open) setTarget(currentFolderId);
  }, [open, currentFolderId]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <FolderPicker value={target} onChange={setTarget} disabledId={disabledId} />
        <DialogFooter>
          <Button
            variant="ghost"
            className="md:mr-auto"
            onClick={() => {
              setCreating(true);
            }}
          >
            <FolderPlus />
            New folder
          </Button>
          <DialogCancel />
          <Button
            disabled={pending || target === currentFolderId}
            onClick={() => {
              onMove(target);
            }}
          >
            {pending ? <Spinner /> : null}
            <span className="max-w-60 truncate">Move to {targetName}</span>
          </Button>
        </DialogFooter>
        <NewFolderDialog open={creating} onOpenChange={setCreating} parentId={target} />
      </DialogContent>
    </Dialog>
  );
}
