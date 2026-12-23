import { useState } from "react";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Film01, Folder, FolderPlus, SearchMd, Settings01, Upload01 } from "@untitledui/icons";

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

/** The folder cards while the first page is on its way. */
function FolderSkeletons() {
  return (
    <Section title="Folders" className="gap-3 *:first:min-h-0">
      <div className={FOLDER_GRID}>
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="border-border flex h-16 items-center gap-3 rounded-xl border px-4">
            <Skeleton className="h-5 w-6 rounded-xs" />
            <div className="flex flex-col gap-2">
              <Skeleton className="h-2.5 w-26" />
              <Skeleton className="h-2.5 w-16" />
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}

function VideoSkeletons() {
  return (
    <div role="status" aria-label="Loading the library" className={GRID}>
      {Array.from({ length: 12 }, (_, index) => (
        <div key={index} className="flex flex-col gap-3">
          <Skeleton className="aspect-video w-full rounded-md" />
          <Skeleton className="h-2.5 w-2/3" />
          <Skeleton className="h-2.5 w-1/3" />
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

  const failed = browse.isError && !firstPage;
  /** A folder's own name and crumbs are not known before its first page. */
  const nameless = folderId !== null && !failed && folderName === null;
  const rootDescription = canEdit
    ? `Every folder and video of ${orgName}. Drop files anywhere to upload them.`
    : `Every folder and video of ${orgName} you may see.`;
  // The ancestors end with the folder on screen, which the title names.
  const crumbs: PageCrumb[] | undefined =
    browse.isPending && folderId !== null
      ? [{ label: ROOT_LABEL, to: "/library" }]
      : firstPage && firstPage.ancestors.length > 0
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
  const onlyFolders = layout === "grid" && !hasVideos && status === "all" && !browse.isPending;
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
          variant="outline"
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
        Import from URL
      </Button>
      <Button
        onClick={() => {
          setUploading("file");
        }}
      >
        Upload
      </Button>
    </>
  );

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        crumbs={crumbs}
        title={nameless ? <Skeleton className="h-6 w-50" /> : (folderName ?? ROOT_LABEL)}
        description={
          phone ? undefined : nameless ? (
            <Skeleton className="h-2.5 w-80" />
          ) : folderId === null || failed ? (
            rootDescription
          ) : (
            (folder?.description ?? undefined)
          )
        }
        // Only the settings are left on a phone: one small button beside the name.
        inlineActions={phone}
        actions={
          canEdit && !browse.isPending && (folder || !phone) ? (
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

      {browse.isPending ? <FolderSkeletons /> : null}
      {failed ? (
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
          // A viewer at the top with nothing shared has no folders to speak of.
          icon={canEdit || folderId ? Film01 : Folder}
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
      {browse.isPending || (firstPage && !isEmpty) ? (
        <Section
          title={mainHeading.title}
          count={browse.isPending ? undefined : mainHeading.count}
          actions={toolbar}
          className={onlyFolders ? "gap-3" : undefined}
        >
          {browse.isPending ? <VideoSkeletons /> : null}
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
