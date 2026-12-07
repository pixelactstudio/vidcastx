import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Film, FolderPlus, Upload } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { useCreateFolder } from "#app/features/library/api/folder-mutations";
import { browseQueryOptions } from "#app/features/library/api/library-queries";
import { FolderBreadcrumbs } from "#app/features/library/components/folder-breadcrumbs";
import { FolderCard } from "#app/features/library/components/folder-card";
import { FolderNameDialog } from "#app/features/library/components/folder-name-dialog";
import { UploadDialog } from "#app/features/library/components/upload-dialog";
import { VideoActionsMenu } from "#app/features/library/components/video-actions-menu";
import { pinnedFirst, ROOT_LABEL } from "#app/features/library/utils/browse";
import { useActiveOrg } from "#app/features/organizations";
import { VideoCard } from "#app/features/videos";

const GRID = "grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4";

function LibrarySkeleton() {
  return (
    <div className={GRID}>
      {Array.from({ length: 8 }, (_, index) => (
        <div key={index} className="flex flex-col gap-2">
          <Skeleton className="aspect-video w-full" />
          <Skeleton className="h-3 w-2/3" />
          <Skeleton className="h-3 w-1/3" />
        </div>
      ))}
    </div>
  );
}

export function LibraryPage({ folderId }: { folderId: string | null }) {
  const { id: orgId } = useActiveOrg();
  const browse = useQuery(browseQueryOptions(orgId, folderId));
  const createFolder = useCreateFolder(folderId);
  const [creating, setCreating] = useState(false);
  const [uploading, setUploading] = useState(false);

  const folders = browse.data ? pinnedFirst(browse.data.pinnedFolders, browse.data.folders) : [];
  const videos = browse.data ? pinnedFirst(browse.data.pinnedVideos, browse.data.videos) : [];
  const title = browse.data?.folder?.name ?? ROOT_LABEL;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <FolderBreadcrumbs ancestors={browse.data?.ancestors ?? []} />
        <PageHeader
          title={title}
          actions={
            <>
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
                <Upload />
                Upload
              </Button>
            </>
          }
        />
      </div>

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

      {browse.data && folders.length === 0 && videos.length === 0 ? (
        <EmptyState
          icon={Film}
          title={folderId ? "This folder is empty" : "Your library is empty"}
          description="Upload a video or create a folder to get started."
        >
          <Button
            onClick={() => {
              setUploading(true);
            }}
          >
            <Upload />
            Upload a video
          </Button>
        </EmptyState>
      ) : null}

      {folders.length > 0 ? (
        <section className="flex flex-col gap-3" aria-label="Folders">
          <h2 className="text-muted-foreground text-xs font-medium">Folders</h2>
          <div className={GRID}>
            {folders.map((folder) => (
              <FolderCard key={folder.id} folder={folder} />
            ))}
          </div>
        </section>
      ) : null}

      {videos.length > 0 ? (
        <section className="flex flex-col gap-3" aria-label="Videos">
          <h2 className="text-muted-foreground text-xs font-medium">Videos</h2>
          <div className={GRID}>
            {videos.map((video) => (
              <VideoCard key={video.id} video={video} actions={<VideoActionsMenu video={video} />} />
            ))}
          </div>
        </section>
      ) : null}

      <FolderNameDialog
        open={creating}
        onOpenChange={setCreating}
        title="New folder"
        submitLabel="Create folder"
        onSubmit={(name) => createFolder.mutateAsync(name)}
      />
      <UploadDialog open={uploading} onOpenChange={setUploading} folderId={folderId} />
    </div>
  );
}
