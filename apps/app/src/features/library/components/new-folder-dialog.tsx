import { useQuery } from "@tanstack/react-query";

import { useCreateFolder } from "#app/features/library/api/folder-mutations";
import { folderLevelQueryOptions } from "#app/features/library/api/library-queries";
import { FolderNameDialog } from "#app/features/library/components/folder-name-dialog";
import { useActiveOrg } from "#app/features/organizations";

interface NewFolderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Where the folder goes; `null` is the library root. */
  parentId: string | null;
}

/** Names and creates a folder inside `parentId`. */
export function NewFolderDialog({ open, onOpenChange, parentId }: NewFolderDialogProps) {
  const { id: orgId } = useActiveOrg();
  const createFolder = useCreateFolder(parentId);
  const parent = useQuery({ ...folderLevelQueryOptions(orgId, parentId), enabled: open && parentId !== null });
  const parentName = parentId === null ? null : (parent.data?.ancestors.at(-1)?.name ?? null);
  return (
    <FolderNameDialog
      open={open}
      onOpenChange={onOpenChange}
      title="New folder"
      description={parentName ? `It is created inside ${parentName}.` : undefined}
      submitLabel="Create folder"
      onSubmit={(name) => createFolder.mutateAsync(name)}
    />
  );
}
