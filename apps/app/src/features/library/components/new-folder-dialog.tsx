import { FolderPlus } from "@untitledui/icons";

import { useCreateFolder } from "#app/features/library/api/folder-mutations";
import { FolderNameDialog } from "#app/features/library/components/folder-name-dialog";

interface NewFolderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Where the folder goes; `null` is the library root. */
  parentId: string | null;
}

/** Names and creates a folder inside `parentId`. */
export function NewFolderDialog({ open, onOpenChange, parentId }: NewFolderDialogProps) {
  const createFolder = useCreateFolder(parentId);
  return (
    <FolderNameDialog
      open={open}
      onOpenChange={onOpenChange}
      icon={FolderPlus}
      title="New folder"
      description={parentId ? "It is created inside the folder you are looking at." : undefined}
      submitLabel="Create folder"
      onSubmit={(name) => createFolder.mutateAsync(name)}
    />
  );
}
