import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { RotateCcw, Trash2 } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { VideoCardData } from "#app/features/videos";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { useActiveOrg, useCanManage } from "#app/features/organizations";
import { trashQueryOptions, useDeleteVideoPermanently, useRestoreVideo, VideoCard } from "#app/features/videos";

const PAGE_SIZE = 24;

function TrashedVideo({ video, canManage }: { video: VideoCardData; canManage: boolean }) {
  const restore = useRestoreVideo();
  const remove = useDeleteVideoPermanently();
  const [confirming, setConfirming] = useState(false);

  return (
    <div className="flex flex-col gap-2">
      <VideoCard video={video} linked={false} />
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={restore.isPending}
          onClick={() => {
            restore.mutate(video.id);
          }}
        >
          <RotateCcw />
          Restore
        </Button>
        {canManage ? (
          <Button
            variant="destructive"
            size="sm"
            onClick={() => {
              setConfirming(true);
            }}
          >
            <Trash2 />
            Delete permanently
          </Button>
        ) : null}
      </div>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Delete permanently?"
        description={`"${video.title}" and every stored file will be removed. This cannot be undone.`}
        confirmLabel="Delete permanently"
        destructive
        pending={remove.isPending}
        onConfirm={() => {
          remove.mutate(video.id, {
            onSuccess: () => {
              setConfirming(false);
            },
          });
        }}
      />
    </div>
  );
}

export function TrashPage() {
  const { id: orgId } = useActiveOrg();
  const canManage = useCanManage();
  const [page, setPage] = useState(1);
  const trash = useQuery(trashQueryOptions(orgId, page, PAGE_SIZE));

  const emptyPage = trash.data?.videos.length === 0 && page > 1;
  useEffect(() => {
    // The last item of a page was restored or deleted: step back.
    if (emptyPage) setPage((current) => current - 1);
  }, [emptyPage]);

  const totalPages = trash.data ? Math.max(1, Math.ceil(trash.data.total / PAGE_SIZE)) : 1;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Trash"
        description={
          canManage
            ? "Trashed videos do not play. Restore them, or delete them permanently."
            : "Trashed videos do not play. You can restore them; only owners and admins can delete them permanently."
        }
      />

      {trash.isPending ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="aspect-video w-full" />
          ))}
        </div>
      ) : null}
      {trash.isError ? (
        <ErrorState
          title="Could not load the trash"
          error={trash.error}
          onRetry={() => {
            void trash.refetch();
          }}
        />
      ) : null}
      {trash.data && trash.data.videos.length === 0 ? (
        <EmptyState icon={Trash2} title="The trash is empty" description="Videos you trash show up here." />
      ) : null}

      {trash.data && trash.data.videos.length > 0 ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {trash.data.videos.map((video) => (
              <TrashedVideo key={video.id} video={video} canManage={canManage} />
            ))}
          </div>
          {totalPages > 1 ? (
            <div className="flex items-center justify-between">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => {
                  setPage((current) => current - 1);
                }}
              >
                Previous
              </Button>
              <span className="text-muted-foreground text-xs">
                Page {page} of {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => {
                  setPage((current) => current + 1);
                }}
              >
                Next
              </Button>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
