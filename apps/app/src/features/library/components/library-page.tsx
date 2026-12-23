import { useState } from "react";
import { keepPreviousData, useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { Film01, FolderPlus, SearchMd, Settings01, Upload01 } from "@untitledui/icons";
import { toast } from "sonner";

import { Button } from "@vidcastx/ui/components/button";
import { Checkbox } from "@vidcastx/ui/components/checkbox";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { FileDropOverlay } from "@vidcastx/ui/sdk/file-dropzone";

import type { LibrarySort, LibraryView, StatusFilter } from "#app/features/library/utils/library-view";
import type { PageCrumb } from "#app/lib/page-crumbs";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { browseQueryOptions } from "#app/features/library/api/library-queries";
import { BulkActionBar } from "#app/features/library/components/bulk-action-bar";
import { FolderCard } from "#app/features/library/components/folder-card";
import { FolderSettingsDialog } from "#app/features/library/components/folder-settings-dialog";
import { LibraryTable } from "#app/features/library/components/library-table";
import { LibraryToolbar } from "#app/features/library/components/library-toolbar";
import { NewFolderDialog } from "#app/features/library/components/new-folder-dialog";
import { UploadDialog } from "#app/features/library/components/upload-dialog";
import { VideoActionsMenu } from "#app/features/library/components/video-actions-menu";
import { countLabel, ROOT_LABEL } from "#app/features/library/utils/browse";
import { matchesQuery, sortFolders } from "#app/features/library/utils/library-view";
import { useActiveOrg, useCanEdit, useCanManage } from "#app/features/organizations";
import { ACCEPT_ATTRIBUTE, startUpload, titleFromFilename, validateUploadFile } from "#app/features/uploads";
import { VideoCard } from "#app/features/videos";
import { queryKeys } from "#app/lib/query-keys";
import { useDebouncedValue } from "#app/lib/use-debounced-value";
import { useSelection } from "#app/lib/use-selection";

/** How long the search box waits for typing to stop before asking the API. */
const SEARCH_DEBOUNCE_MS = 300;

const GRID = "grid gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4";
const FOLDER_GRID = "grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4";

function LibrarySkeleton() {
  return (
    <div className={GRID}>
      {Array.from({ length: 8 }, (_, index) => (
        <div key={index} className="flex flex-col gap-3">
          <Skeleton className="aspect-video w-full rounded-lg" />
          <Skeleton className="h-3 w-2/3" />
          <Skeleton className="h-3 w-1/3" />
        </div>
      ))}
    </div>
  );
}

interface LibraryPageProps {
  folderId: string | null;
  view: LibraryView;
  onViewChange: (view: LibraryView) => void;
  sort: LibrarySort;
  onSortChange: (sort: LibrarySort) => void;
}

export function LibraryPage({ folderId, view, onViewChange, sort, onSortChange }: LibraryPageProps) {
  const { id: orgId } = useActiveOrg();
  const canManage = useCanManage();
  // Viewers only watch (MKT-16): no folders, uploads or folder settings.
  const canEdit = useCanEdit();
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [editingFolder, setEditingFolder] = useState(false);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const searched = useDebouncedValue(query, SEARCH_DEBOUNCE_MS);
  // The API sorts, filters and pages the videos; the next filter's first page replaces the list once it arrives.
  const browse = useInfiniteQuery({
    ...browseQueryOptions(orgId, folderId, { sort, status, query: searched }),
    placeholderData: keepPreviousData,
  });

  const firstPage = browse.data?.pages[0];
  const folder = firstPage?.folder ?? null;
  const allFolders = firstPage ? [...firstPage.pinnedFolders, ...firstPage.folders] : [];
  // Folders have no status: a status filter shows videos only.
  const folders = sortFolders(
    status === "all" ? allFolders.filter((item) => matchesQuery(item.name, query)) : [],
    sort,
  );
  const videos = browse.data?.pages.flatMap((page) => [...page.pinnedVideos, ...page.videos]) ?? [];
  const videoCount = firstPage?.videoCount ?? 0;
  const selection = useSelection(videos.map((video) => video.id));
  const filtering = query.trim() !== "" || status !== "all";
  const isEmpty = firstPage !== undefined && !filtering && allFolders.length === 0 && videoCount === 0;
  const visibility = folder?.defaultVideoPrivate === false ? "public" : "private";

  const summary = [
    countLabel(videoCount, "video"),
    ...(allFolders.length > 0 ? [countLabel(allFolders.length, "folder")] : []),
  ].join(" · ");
  const playback = visibility === "public" ? "new videos start public" : "new videos default to signed playback";
  const description = folder
    ? [folder.description, `${summary} · ${playback}`].filter(Boolean).join(" · ")
    : "Every folder and video in the organization. Drop files anywhere to upload.";
  // The ancestors end with the folder on screen, which the title names.
  const crumbs: PageCrumb[] | undefined =
    firstPage && firstPage.ancestors.length > 0
      ? [
          { label: ROOT_LABEL, to: "/library" },
          ...firstPage.ancestors.slice(0, -1).map((ancestor) => ({
            label: ancestor.name,
            to: "/library" as const,
            folder: ancestor.id,
          })),
        ]
      : undefined;

  function uploadDropped(files: File[]) {
    const accepted = files.filter((file) => validateUploadFile(file) === null);
    for (const file of accepted) {
      startUpload({
        file,
        title: titleFromFilename(file.name),
        folderId,
        visibility,
        onSettled: () => {
          void queryClient.invalidateQueries({ queryKey: queryKeys.library(orgId) });
        },
      });
    }
    if (accepted.length > 0) {
      toast.success(`Uploading ${countLabel(accepted.length, "video")} to ${folder?.name ?? ROOT_LABEL}`);
    }
    const skipped = files.length - accepted.length;
    if (skipped > 0)
      toast.error(`${String(skipped)} ${skipped === 1 ? "file is" : "files are"} not a video`, { duration: Infinity });
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        crumbs={crumbs}
        title={folder?.name ?? ROOT_LABEL}
        description={description}
        actions={
          canEdit ? (
            <>
              {folder ? (
                <Button
                  variant="ghost"
                  onClick={() => {
                    setEditingFolder(true);
                  }}
                >
                  <Settings01 />
                  Folder settings
                </Button>
              ) : null}
              <Button
                variant="outline"
                onClick={() => {
                  setCreating(true);
                }}
              >
                <FolderPlus />
                New folder
              </Button>
              <Button
                onClick={() => {
                  setUploading(true);
                }}
              >
                <Upload01 />
                Upload
              </Button>
            </>
          ) : undefined
        }
      />

      {isEmpty ? null : (
        <LibraryToolbar
          query={query}
          onQueryChange={setQuery}
          status={status}
          onStatusChange={setStatus}
          sort={sort}
          onSortChange={onSortChange}
          view={view}
          onViewChange={onViewChange}
          summary={firstPage ? summary : null}
        />
      )}

      {browse.isPending ? <LibrarySkeleton /> : null}
      {browse.isError ? (
        <ErrorState
          title="Could not load the library"
          error={browse.error}
          onRetry={() => {
            void browse.refetch();
          }}
        />
      ) : null}

      {isEmpty ? (
        <EmptyState
          icon={Film01}
          title={folderId ? "This folder is empty" : "Your library is empty"}
          description={
            canEdit
              ? "Upload a video, drop files anywhere on this page, or create a folder to get started."
              : "Nothing has been shared with you here yet."
          }
        >
          {canEdit ? (
            <Button
              onClick={() => {
                setUploading(true);
              }}
            >
              <Upload01 />
              Upload a video
            </Button>
          ) : null}
        </EmptyState>
      ) : null}

      {firstPage && !isEmpty && filtering && folders.length === 0 && videos.length === 0 ? (
        <EmptyState
          icon={SearchMd}
          title="Nothing here matches the filter"
          description="Only this folder is searched. Try another name, or look across the whole library."
        >
          <Button
            variant="outline"
            onClick={() => {
              setQuery("");
              setStatus("all");
            }}
          >
            Clear filters
          </Button>
        </EmptyState>
      ) : null}

      {view === "list" && (folders.length > 0 || videos.length > 0) ? (
        <LibraryTable folders={folders} videos={videos} selection={selection} />
      ) : null}

      {view === "grid" && folders.length > 0 ? (
        <section className="flex flex-col gap-3" aria-label="Folders">
          <h2 className="text-muted-foreground text-sm font-medium">Folders</h2>
          <div className={FOLDER_GRID}>
            {folders.map((item) => (
              <FolderCard key={item.id} folder={item} />
            ))}
          </div>
        </section>
      ) : null}

      {view === "grid" && videos.length > 0 ? (
        <section className="flex flex-col gap-3" aria-label="Videos">
          <div className="flex items-center gap-3">
            <Checkbox
              aria-label="Select all videos"
              checked={selection.allSelected}
              indeterminate={selection.count > 0 && !selection.allSelected}
              onCheckedChange={(checked) => {
                selection.setAll(checked);
              }}
            />
            <h2 className="text-muted-foreground text-sm font-medium">Videos</h2>
          </div>
          <div className={GRID}>
            {videos.map((video) => (
              <VideoCard
                key={video.id}
                video={video}
                actions={<VideoActionsMenu video={video} />}
                selection={{
                  selected: selection.isSelected(video.id),
                  selecting: selection.count > 0,
                  onSelectedChange: () => {
                    selection.toggle(video.id);
                  },
                }}
              />
            ))}
          </div>
        </section>
      ) : null}

      {browse.hasNextPage ? (
        <div className="flex flex-col items-center gap-2">
          <p className="text-muted-foreground text-sm tabular-nums">
            Showing {videos.length.toLocaleString("en-US")} of {videoCount.toLocaleString("en-US")} videos
          </p>
          <Button
            variant="outline"
            disabled={browse.isFetchingNextPage}
            onClick={() => {
              void browse.fetchNextPage();
            }}
          >
            {browse.isFetchingNextPage ? "Loading…" : "Load more videos"}
          </Button>
        </div>
      ) : null}

      <BulkActionBar videos={videos} selection={selection} canManage={canManage} folderId={folderId} />
      {canEdit ? (
        <FileDropOverlay
          accept={ACCEPT_ATTRIBUTE}
          label={`Drop to upload to ${folder?.name ?? ROOT_LABEL}`}
          onFiles={uploadDropped}
          onReject={(rejected) => {
            toast.error(
              `${String(rejected.length)} ${rejected.length === 1 ? "file is" : "files are"} not a video and ${rejected.length === 1 ? "was" : "were"} skipped`,
              { duration: Infinity },
            );
          }}
        />
      ) : null}
      <NewFolderDialog open={creating} onOpenChange={setCreating} parentId={folderId} />
      <UploadDialog open={uploading} onOpenChange={setUploading} folderId={folderId} defaultVisibility={visibility} />
      {folder ? (
        <FolderSettingsDialog open={editingFolder} onOpenChange={setEditingFolder} folderId={folder.id} />
      ) : null}
    </div>
  );
}
