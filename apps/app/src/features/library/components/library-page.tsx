import { useState } from "react";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Film01, FolderPlus, Link01, SearchMd, Settings01, Upload01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { LoadMore } from "@vidcastx/ui/components/pagination";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { FileDropOverlay } from "@vidcastx/ui/sdk/file-dropzone";

import type { LibrarySort, LibraryView, StatusFilter } from "#app/features/library/utils/library-view";
import type { UploadSource } from "#app/features/library/validator/library-schema";
import type { PageCrumb } from "#app/lib/page-crumbs";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { Section } from "#app/components/section";
import { browseQueryOptions } from "#app/features/library/api/library-queries";
import { BulkActionBar } from "#app/features/library/components/bulk-action-bar";
import { FolderCard } from "#app/features/library/components/folder-card";
import { FolderSettingsDialog } from "#app/features/library/components/folder-settings-dialog";
import { LibraryTable } from "#app/features/library/components/library-table";
import { LibraryToolbar } from "#app/features/library/components/library-toolbar";
import { NewFolderDialog } from "#app/features/library/components/new-folder-dialog";
import { PhoneVideoRow } from "#app/features/library/components/phone-video-row";
import { UploadDialog } from "#app/features/library/components/upload-dialog";
import { VideoActionsMenu } from "#app/features/library/components/video-actions-menu";
import { useUploadFiles } from "#app/features/library/hooks/use-upload-files";
import { ROOT_LABEL } from "#app/features/library/utils/browse";
import { matchesQuery, sortFolders } from "#app/features/library/utils/library-view";
import { useActiveOrg, useCanEdit, useCanManage } from "#app/features/organizations";
import { FailedVideoAction, VideoCard } from "#app/features/videos";
import { useDebouncedValue } from "#app/lib/use-debounced-value";
import { useIsPhone } from "#app/lib/use-media-query";
import { useSelection } from "#app/lib/use-selection";

/** How long the search box waits for typing to stop before asking the API. */
const SEARCH_DEBOUNCE_MS = 300;
/** Folder cards shown before "Show all". */
const FOLDERS_SHOWN = 8;

const GRID = "grid items-start gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4";
const FOLDER_GRID = "grid grid-cols-2 gap-3 md:gap-5 lg:grid-cols-3 xl:grid-cols-4";

function LibrarySkeleton() {
  return (
    <div role="status" aria-label="Loading the library" className="flex flex-col gap-8">
      <Section title="Folders">
        <div className={FOLDER_GRID}>
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-16 w-full rounded-md" />
          ))}
        </div>
      </Section>
      <Section title="Videos">
        <div className={GRID}>
          {Array.from({ length: 8 }, (_, index) => (
            <div key={index} className="flex flex-col gap-3">
              <Skeleton className="aspect-video w-full rounded-md" />
              <Skeleton className="h-3 w-2/3" />
              <Skeleton className="h-3 w-1/3" />
            </div>
          ))}
        </div>
      </Section>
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
  const { id: orgId, name: orgName } = useActiveOrg();
  const canManage = useCanManage();
  // Viewers only watch (MKT-16): no folders, uploads or folder settings.
  const canEdit = useCanEdit();
  // A phone has one layout: folder cards, then the videos as rows. Creating is behind the top bar's "+".
  const phone = useIsPhone();
  const layout = phone ? "grid" : view;
  const [creating, setCreating] = useState(false);
  const [uploading, setUploading] = useState<UploadSource | null>(null);
  const [editingFolder, setEditingFolder] = useState(false);
  const [allShown, setAllShown] = useState(false);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  /** How many videos the folder has when nothing is filtered; null until the API said. */
  const [folderVideoCount, setFolderVideoCount] = useState<number | null>(null);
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
  const folders = sortFolders(status === "all" ? allFolders.filter((item) => matchesQuery(item.name, query)) : []);
  const shownFolders = allShown ? folders : folders.slice(0, FOLDERS_SHOWN);
  const videos = browse.data?.pages.flatMap((page) => [...page.pinnedVideos, ...page.videos]) ?? [];
  const videoCount = firstPage?.videoCount ?? 0;
  const selection = useSelection(videos.filter((video) => video.canEdit).map((video) => video.id));
  const filtering = query.trim() !== "" || status !== "all";
  // The page may still show the answer to the filter before, so only an answer to no filter counts here.
  const unfilteredAnswer = firstPage && !browse.isPlaceholderData && searched.trim() === "" && status === "all";
  if (unfilteredAnswer && folderVideoCount !== videoCount) setFolderVideoCount(videoCount);
  const hasVideos = folderVideoCount !== 0;
  const isEmpty = firstPage !== undefined && !filtering && allFolders.length === 0 && !hasVideos;
  const noMatch = firstPage !== undefined && filtering && folders.length === 0 && videos.length === 0;
  const visibility = folder?.defaultVideoPrivate === false ? "public" : "private";
  const folderName = folder?.name ?? null;
  const uploadFiles = useUploadFiles({ folderId, folderName, visibility });

  const rootDescription = canEdit
    ? `Every folder and video of ${orgName}. Drop files anywhere to upload them.`
    : `Every folder and video of ${orgName} you may see.`;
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

  const toolbar = (
    <LibraryToolbar
      query={query}
      onQueryChange={setQuery}
      status={status}
      onStatusChange={setStatus}
      sort={sort}
      onSortChange={onSortChange}
      view={view}
      onViewChange={onViewChange}
    />
  );

  // Subfolders and no videos: the folders are the page's one list. A status filter shows videos only.
  const onlyFolders = layout === "grid" && !hasVideos && status === "all";
  let mainHeading = { title: "Videos", count: videoCount };
  if (layout === "list") mainHeading = { title: "Folders and videos", count: folders.length + videoCount };
  else if (onlyFolders) mainHeading = { title: "Folders", count: folders.length };

  const folderCards = (
    <>
      <div className={FOLDER_GRID}>
        {shownFolders.map((item) => (
          <FolderCard key={item.id} folder={item} parentName={folderName} canEdit={canEdit} />
        ))}
      </div>
      {folders.length > shownFolders.length ? (
        <Button
          variant="ghost"
          className="self-start"
          onClick={() => {
            setAllShown(true);
          }}
        >
          Show all {folders.length.toLocaleString("en-US")} folders
        </Button>
      ) : null}
    </>
  );

  const uploadButtons = (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setUploading("url");
        }}
      >
        <Link01 />
        Import from URL
      </Button>
      <Button
        onClick={() => {
          setUploading("file");
        }}
      >
        <Upload01 />
        Upload
      </Button>
    </>
  );

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        crumbs={crumbs}
        title={folderId === null ? ROOT_LABEL : (folderName ?? <Skeleton className="h-7 w-48" />)}
        description={phone ? undefined : folderId === null ? rootDescription : (folder?.description ?? undefined)}
        // Only the settings are left on a phone: one small button beside the name.
        inlineActions={phone}
        actions={
          canEdit && (folder || !phone) ? (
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
              {phone ? null : (
                <Button
                  variant="outline"
                  onClick={() => {
                    setCreating(true);
                  }}
                >
                  <FolderPlus />
                  New folder
                </Button>
              )}
              {/* An empty folder has the button in its middle. */}
              {phone || isEmpty ? null : (
                <Button
                  onClick={() => {
                    setUploading("file");
                  }}
                >
                  <Upload01 />
                  Upload
                </Button>
              )}
            </>
          ) : undefined
        }
      />

      {browse.isPending ? <LibrarySkeleton /> : null}
      {browse.isError && !firstPage ? (
        <ErrorState
          title="The library could not be loaded"
          description="The server did not answer. Your videos are safe."
          error={browse.error}
          onRetry={() => {
            void browse.refetch();
          }}
        />
      ) : null}

      {isEmpty ? (
        <EmptyState
          icon={Film01}
          title={
            folderId
              ? "This folder is empty"
              : canEdit
                ? "Your library is empty"
                : "Nothing has been shared with you yet"
          }
          description={
            canEdit
              ? "Upload a video, or drop files anywhere on this page."
              : folderId
                ? undefined
                : "An admin can give you access to a folder."
          }
        >
          {canEdit ? uploadButtons : null}
        </EmptyState>
      ) : null}

      {layout === "grid" && !onlyFolders && folders.length > 0 ? (
        // Without the toolbar the heading is only as high as its words.
        <Section title="Folders" count={folders.length} className="gap-3 *:first:min-h-0">
          {folderCards}
        </Section>
      ) : null}

      {/* One section for the toolbar, whatever it lists: in another one the field someone types in would be a new one. */}
      {firstPage && !isEmpty ? (
        <Section {...mainHeading} actions={toolbar} className={onlyFolders ? "gap-3" : undefined}>
          {onlyFolders && folders.length > 0 ? folderCards : null}
          {layout === "list" && (folders.length > 0 || videos.length > 0) ? (
            <LibraryTable
              label="Folders and videos"
              folders={folders}
              videos={videos}
              selection={canEdit ? selection : undefined}
              parentName={folderName}
              canEdit={canEdit}
            />
          ) : null}
          {layout === "grid" && videos.length > 0 && phone ? (
            <ul aria-label="Videos">
              {videos.map((video) => (
                <PhoneVideoRow key={video.id} video={video} selection={canEdit ? selection : undefined} />
              ))}
            </ul>
          ) : null}
          {layout === "grid" && videos.length > 0 && !phone ? (
            <div className={GRID}>
              {videos.map((video) => (
                <VideoCard
                  key={video.id}
                  video={video}
                  actions={<VideoActionsMenu video={video} />}
                  failedAction={<FailedVideoAction video={video} />}
                  selection={
                    video.canEdit
                      ? {
                          selected: selection.isSelected(video.id),
                          selecting: selection.count > 0,
                          onSelectedChange: () => {
                            selection.toggle(video.id);
                          },
                        }
                      : undefined
                  }
                />
              ))}
            </div>
          ) : null}
        </Section>
      ) : null}

      {noMatch ? (
        <EmptyState
          icon={SearchMd}
          title={query.trim() ? `Nothing here matches “${query.trim()}”` : "Nothing here matches this filter"}
          description={
            <>
              Only this folder was searched. To search every title, open <Link to="/videos">All videos</Link>.
            </>
          }
        >
          <Button
            variant="outline"
            onClick={() => {
              setQuery("");
              setStatus("all");
            }}
          >
            Clear filter
          </Button>
        </EmptyState>
      ) : null}

      {browse.hasNextPage ? (
        <LoadMore
          summary={`Showing ${videos.length.toLocaleString("en-US")} of ${videoCount.toLocaleString("en-US")} videos`}
          pending={browse.isFetchingNextPage}
          onLoadMore={() => {
            void browse.fetchNextPage();
          }}
        />
      ) : null}

      <BulkActionBar videos={videos} selection={selection} canManage={canManage} folderId={folderId} />
      {canEdit ? (
        <FileDropOverlay
          label={`Drop to upload to ${folderName ?? ROOT_LABEL}`}
          description="MP4, MOV, WebM, MKV and more, up to 50 GB each"
          className="top-20 right-4 bottom-4 left-4 md:left-20 lg:left-68"
          onFiles={uploadFiles}
        />
      ) : null}
      <NewFolderDialog open={creating} onOpenChange={setCreating} parentId={folderId} />
      <UploadDialog
        open={uploading !== null}
        onOpenChange={(open) => {
          if (!open) setUploading(null);
        }}
        folderId={folderId}
        initialSource={uploading ?? "file"}
        defaultVisibility={visibility}
      />
      {folder ? (
        <FolderSettingsDialog open={editingFolder} onOpenChange={setEditingFolder} folderId={folder.id} />
      ) : null}
    </div>
  );
}
