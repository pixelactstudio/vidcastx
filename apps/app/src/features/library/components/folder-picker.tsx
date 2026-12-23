import { Fragment } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Folder } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import { FolderRow } from "#app/components/folder";
import { folderLevelQueryOptions } from "#app/features/library/api/library-queries";
import { ROOT_LABEL } from "#app/features/library/utils/browse";
import { sortFolders } from "#app/features/library/utils/library-view";
import { useActiveOrg } from "#app/features/organizations";

interface FolderPickerProps {
  /** The folder currently shown (and chosen); `null` is the library root. */
  value: string | null;
  onChange: (folderId: string | null) => void;
  /** A folder that cannot be navigated into (e.g. the one being moved). */
  disabledId?: string | null;
}

/**
 * Navigate the folder tree level by level. The level on screen is the
 * selection: "Library › Marketing" means "Marketing".
 */
export function FolderPicker({ value, onChange, disabledId = null }: FolderPickerProps) {
  const { id: orgId } = useActiveOrg();
  const level = useQuery(folderLevelQueryOptions(orgId, value));

  const folders = sortFolders(level.data ? [...level.data.pinnedFolders, ...level.data.folders] : []);
  const steps = [{ id: null, name: ROOT_LABEL }, ...(level.data?.ancestors ?? [])];

  return (
    <div className="border-border overflow-hidden rounded-md border">
      <div className="border-border flex flex-wrap items-center gap-1.5 border-b px-3 py-2 text-sm font-medium">
        <Folder aria-hidden className="text-icon size-4 shrink-0" />
        {steps.map((step, index) => (
          <Fragment key={step.id ?? "root"}>
            {index > 0 ? <ChevronRight aria-hidden className="text-icon size-4" /> : null}
            <button
              type="button"
              className="text-muted-foreground last:text-foreground hover:text-foreground focus-visible:ring-ring rounded-xs outline-none focus-visible:ring-2"
              onClick={() => {
                onChange(step.id);
              }}
            >
              {step.name}
            </button>
          </Fragment>
        ))}
      </div>
      <div className="h-48 overflow-y-auto p-1">
        {level.isPending ? (
          <div role="status" aria-label="Loading folders" className="flex flex-col gap-2 p-2">
            <Skeleton className="h-5 w-1/2" />
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-5 w-2/5" />
          </div>
        ) : null}
        {level.isLoadingError ? (
          <div role="alert" className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <p className="text-muted-foreground text-sm">The folders could not be loaded</p>
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => {
                void level.refetch();
              }}
            >
              Try again
            </Button>
          </div>
        ) : null}
        {level.data && folders.length === 0 ? (
          <p className="text-muted-foreground flex h-full items-center justify-center text-sm">No folders in here</p>
        ) : null}
        {folders.length > 0 ? (
          <ul>
            {folders.map((folder) => (
              <li key={folder.id}>
                <FolderRow
                  type="button"
                  name={folder.name}
                  color={folder.color}
                  disabled={folder.id === disabledId}
                  aria-label={folder.name}
                  className="disabled:pointer-events-none disabled:opacity-50"
                  onClick={() => {
                    onChange(folder.id);
                  }}
                />
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
