import { useEffect, useState } from "react";
import { FolderInput, FolderPlus } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";

import { DialogCancel, DialogIconHeader } from "#app/components/dialog-parts";
import { Spinner } from "#app/components/spinner";
import { FolderPicker } from "#app/features/library/components/folder-picker";
import { NewFolderDialog } from "#app/features/library/components/new-folder-dialog";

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

/** Pick a folder by opening it, then "Move here". */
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
  const [creating, setCreating] = useState(false);
  const [target, setTarget] = useState<string | null>(currentFolderId);

  useEffect(() => {
    if (open) setTarget(currentFolderId);
  }, [open, currentFolderId]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogIconHeader icon={FolderInput}>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogIconHeader>
        <FolderPicker value={target} onChange={setTarget} disabledId={disabledId} />
        <DialogFooter>
          <Button
            variant="ghost"
            className="sm:mr-auto"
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
            Move here
          </Button>
        </DialogFooter>
        <NewFolderDialog open={creating} onOpenChange={setCreating} parentId={target} />
      </DialogContent>
    </Dialog>
  );
}
