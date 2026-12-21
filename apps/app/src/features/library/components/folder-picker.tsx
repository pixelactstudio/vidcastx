import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Folder as FolderIcon, Home } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import { ErrorState } from "#app/components/error-state";
import { folderLevelQueryOptions } from "#app/features/library/api/library-queries";
import { ROOT_LABEL } from "#app/features/library/utils/browse";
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
 * selection: "Library / Marketing" means "Marketing".
 */
export function FolderPicker({ value, onChange, disabledId = null }: FolderPickerProps) {
  const { id: orgId } = useActiveOrg();
  const level = useQuery(folderLevelQueryOptions(orgId, value));

  return (
    <div className="flex flex-col gap-2 border p-2 rounded-lg">
      <div className="flex flex-wrap items-center gap-1 text-sm">
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => {
            onChange(null);
          }}
        >
          <Home />
          {ROOT_LABEL}
        </Button>
        {level.data?.ancestors.map((crumb) => (
          <span key={crumb.id} className="flex items-center gap-1">
            <ChevronRight className="text-muted-foreground size-3" />
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => {
                onChange(crumb.id);
              }}
            >
              {crumb.name}
            </Button>
          </span>
        ))}
      </div>
      <div className="max-h-48 min-h-20 overflow-y-auto">
        {level.isPending ? <Skeleton className="h-16 w-full" /> : null}
        {level.isError ? (
          <ErrorState
            title="Could not load folders"
            error={level.error}
            onRetry={() => {
              void level.refetch();
            }}
          />
        ) : null}
        {level.data ? (
          <FolderList
            folders={[...level.data.pinnedFolders, ...level.data.folders].filter((folder) => folder.id !== disabledId)}
            onOpen={onChange}
          />
        ) : null}
      </div>
    </div>
  );
}

function FolderList({ folders, onOpen }: { folders: { id: string; name: string }[]; onOpen: (id: string) => void }) {
  if (folders.length === 0) return <p className="text-muted-foreground p-2 text-sm">No folders here.</p>;
  return (
    <ul className="flex flex-col">
      {folders.map((folder) => (
        <li key={folder.id}>
          <button
            type="button"
            className="hover:bg-muted flex w-full items-center gap-2 px-2 py-1.5 text-left text-sm rounded-md"
            onClick={() => {
              onOpen(folder.id);
            }}
          >
            <FolderIcon className="text-muted-foreground size-4" />
            {folder.name}
          </button>
        </li>
      ))}
    </ul>
  );
}
