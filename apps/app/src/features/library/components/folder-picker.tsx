import { Fragment } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Folder as FolderIcon } from "lucide-react";

import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { FolderSummary } from "#app/features/library/types";
import { ErrorState } from "#app/components/error-state";
import { folderLevelQueryOptions } from "#app/features/library/api/library-queries";
import { folderCounts, ROOT_LABEL } from "#app/features/library/utils/browse";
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

  const folders = level.data ? [...level.data.pinnedFolders, ...level.data.folders] : [];
  const steps = [{ id: null, name: ROOT_LABEL }, ...(level.data?.ancestors ?? [])];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
        {steps.map((step, index) => (
          <Fragment key={step.id ?? "root"}>
            {index > 0 ? <ChevronRight aria-hidden className="text-quaternary size-4" /> : null}
            <button
              type="button"
              className="text-muted-foreground last:text-foreground hover:text-foreground focus-visible:ring-ring/40 rounded-xs outline-none focus-visible:ring-4"
              onClick={() => {
                onChange(step.id);
              }}
            >
              {step.name}
            </button>
          </Fragment>
        ))}
      </div>
      <div className="max-h-56 min-h-20 overflow-y-auto rounded-lg border">
        {level.isPending ? <Skeleton className="h-20 w-full" /> : null}
        {level.isError ? (
          <ErrorState
            title="Could not load folders"
            error={level.error}
            onRetry={() => {
              void level.refetch();
            }}
          />
        ) : null}
        {level.data ? <FolderList folders={folders} disabledId={disabledId} onOpen={onChange} /> : null}
      </div>
    </div>
  );
}

interface FolderListProps {
  folders: FolderSummary[];
  disabledId: string | null;
  onOpen: (id: string) => void;
}

function FolderList({ folders, disabledId, onOpen }: FolderListProps) {
  if (folders.length === 0) return <p className="text-muted-foreground p-4 text-sm">No folders here.</p>;
  return (
    <ul className="divide-y">
      {folders.map((folder) => (
        <li key={folder.id}>
          <button
            type="button"
            disabled={folder.id === disabledId}
            aria-label={folder.name}
            className="hover:bg-secondary focus-visible:bg-secondary flex w-full items-center gap-2.5 px-3 py-2 text-left outline-none disabled:pointer-events-none disabled:opacity-50"
            onClick={() => {
              onOpen(folder.id);
            }}
          >
            <FolderIcon className="text-quaternary size-4 shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{folder.name}</span>
              <span className="text-muted-foreground block text-xs">
                {folder.id === disabledId ? "This folder" : folderCounts(folder)}
              </span>
            </span>
            <ChevronRight aria-hidden className="text-quaternary size-4 shrink-0" />
          </button>
        </li>
      ))}
    </ul>
  );
}
