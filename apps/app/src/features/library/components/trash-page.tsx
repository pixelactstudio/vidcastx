import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, RotateCcw, Trash2 } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import { Checkbox } from "@vidcastx/ui/components/checkbox";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";

import { ConfirmDialog } from "#app/components/confirm-dialog";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { LocalDate } from "#app/components/local-date";
import { PageHeader } from "#app/components/page-header";
import { useBulkVideoAction, useWholeTrashAction } from "#app/features/library/api/bulk-mutations";
import { SelectionBar, SelectionBarButton } from "#app/features/library/components/selection-bar";
import { useSelection } from "#app/features/library/hooks/use-selection";
import { countLabel } from "#app/features/library/utils/browse";
import { pageRangeLabel } from "#app/features/library/utils/library-view";
import { purgeLabel, trashRetentionDays } from "#app/features/library/utils/trash";
import { organizationSettingsQueryOptions, useActiveOrg, useCanManage } from "#app/features/organizations";
import { trashQueryOptions, useDeleteVideoPermanently, useRestoreVideo, VideoThumbnail } from "#app/features/videos";
import { formatDuration } from "#app/lib/format";

const PAGE_SIZE = 20;

interface TrashedVideo {
  id: string;
  title: string;
  duration: number | null;
  thumbnailUrl: string | null;
  deletedAt: Date | string | null;
}

/** For owners and admins: restore, or delete for good, one trashed video. Members see the trash read-only. */
function RowActions({ video, canManage }: { video: TrashedVideo; canManage: boolean }) {
  const restore = useRestoreVideo();
  const remove = useDeleteVideoPermanently();
  const [confirming, setConfirming] = useState(false);

  if (!canManage) return null;
  return (
    <div className="flex justify-end gap-1">
      <Button
        variant="ghost"
        size="sm"
        disabled={restore.isPending}
        onClick={() => {
          restore.mutate(video.id);
        }}
      >
        <RotateCcw />
        Restore
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        className="text-muted-foreground hover:text-destructive"
        aria-label={`Delete ${video.title} permanently`}
        onClick={() => {
          setConfirming(true);
        }}
      >
        <Trash2 />
      </Button>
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

type TrashConfirm = "empty" | "restore-all" | "delete-selected" | null;

export function TrashPage() {
  const { id: orgId } = useActiveOrg();
  const canManage = useCanManage();
  const [page, setPage] = useState(1);
  const [now] = useState(() => Date.now());
  const [confirm, setConfirm] = useState<TrashConfirm>(null);
  const trash = useQuery(trashQueryOptions(orgId, page, PAGE_SIZE));
  const settings = useQuery(organizationSettingsQueryOptions(orgId));
  const retentionDays = trashRetentionDays(settings.data);
  const bulk = useBulkVideoAction();
  const whole = useWholeTrashAction();

  const videos = trash.data?.videos ?? [];
  const total = trash.data?.total ?? 0;
  const selection = useSelection(videos.map((video) => video.id));
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const busy = bulk.isPending || whole.isPending;

  const emptyPage = trash.data?.videos.length === 0 && page > 1;
  useEffect(() => {
    // The last item of a page was restored or deleted: step back.
    if (emptyPage) setPage((current) => current - 1);
  }, [emptyPage]);

  const closeConfirm = () => {
    setConfirm(null);
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Trash"
        description={
          canManage
            ? `Trashed videos stop playing and are deleted for good ${String(retentionDays)} days after they were trashed.`
            : `Trashed videos stop playing and are deleted for good after ${String(retentionDays)} days. Only owners and admins can restore them or delete them sooner.`
        }
        actions={
          total > 0 && canManage ? (
            <>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setConfirm("restore-all");
                }}
              >
                <RotateCcw />
                Restore all
              </Button>
              <Button
                variant="destructive"
                disabled={busy}
                onClick={() => {
                  setConfirm("empty");
                }}
              >
                <Trash2 />
                Empty trash
              </Button>
            </>
          ) : null
        }
      />

      {trash.isPending ? <Skeleton className="h-64 w-full" /> : null}
      {trash.isError ? (
        <ErrorState
          title="Could not load the trash"
          error={trash.error}
          onRetry={() => {
            void trash.refetch();
          }}
        />
      ) : null}
      {trash.data && videos.length === 0 && page === 1 ? (
        <EmptyState icon={Trash2} title="The trash is empty" description="Videos you trash show up here." />
      ) : null}

      {videos.length > 0 ? (
        <div className="bg-card overflow-hidden rounded-xl border shadow-xs">
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox
                    aria-label="Select all videos"
                    checked={selection.allSelected}
                    indeterminate={selection.count > 0 && !selection.allSelected}
                    onCheckedChange={(checked) => {
                      selection.setAll(checked);
                    }}
                  />
                </TableHead>
                <TableHead>Name</TableHead>
                <TableHead className="hidden text-right md:table-cell">Duration</TableHead>
                <TableHead className="hidden sm:table-cell">Trashed</TableHead>
                <TableHead className="hidden sm:table-cell">Deleted for good</TableHead>
                <TableHead className="w-40">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {videos.map((video) => {
                const selected = selection.isSelected(video.id);
                return (
                  <TableRow key={video.id} data-state={selected ? "selected" : undefined}>
                    <TableCell>
                      <Checkbox
                        aria-label={`Select ${video.title}`}
                        checked={selected}
                        onCheckedChange={() => {
                          selection.toggle(video.id);
                        }}
                      />
                    </TableCell>
                    <TableCell className="max-w-0 min-w-56">
                      <span className="flex items-center gap-3 font-medium">
                        <VideoThumbnail url={video.thumbnailUrl} className="w-16 opacity-70 grayscale" />
                        <span className="truncate">{video.title}</span>
                      </span>
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums md:table-cell">
                      {formatDuration(video.duration)}
                    </TableCell>
                    <TableCell className="text-muted-foreground hidden sm:table-cell">
                      <LocalDate value={video.deletedAt} />
                    </TableCell>
                    <TableCell className="text-muted-foreground hidden sm:table-cell">
                      {video.deletedAt ? purgeLabel(video.deletedAt, now, retentionDays) : "—"}
                    </TableCell>
                    <TableCell>
                      <RowActions video={video} canManage={canManage} />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      ) : null}

      {totalPages > 1 ? (
        <nav aria-label="Pages" className="flex items-center justify-end gap-2">
          <span className="text-muted-foreground text-sm tabular-nums">{pageRangeLabel(page, PAGE_SIZE, total)}</span>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Previous page"
            disabled={page <= 1}
            onClick={() => {
              setPage((current) => current - 1);
            }}
          >
            <ChevronLeft />
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Next page"
            disabled={page >= totalPages}
            onClick={() => {
              setPage((current) => current + 1);
            }}
          >
            <ChevronRight />
          </Button>
        </nav>
      ) : null}

      {canManage ? (
        <SelectionBar count={selection.count} pending={bulk.isPending} onClear={selection.clear}>
          <SelectionBarButton
            disabled={busy}
            onClick={() => {
              bulk.mutate({ videoIds: selection.ids, action: { kind: "restore" } }, { onSuccess: selection.clear });
            }}
          >
            <RotateCcw />
            Restore
          </SelectionBarButton>
          <SelectionBarButton
            className="hover:text-red-300"
            disabled={busy}
            onClick={() => {
              setConfirm("delete-selected");
            }}
          >
            <Trash2 />
            Delete permanently
          </SelectionBarButton>
        </SelectionBar>
      ) : null}

      <ConfirmDialog
        open={confirm === "delete-selected"}
        onOpenChange={closeConfirm}
        title={`Delete ${countLabel(selection.count, "video")} permanently?`}
        description="They and every stored file will be removed. This cannot be undone."
        confirmLabel="Delete permanently"
        destructive
        pending={bulk.isPending}
        onConfirm={() => {
          bulk.mutate(
            { videoIds: selection.ids, action: { kind: "delete" } },
            {
              onSuccess: () => {
                selection.clear();
                closeConfirm();
              },
            },
          );
        }}
      />
      <ConfirmDialog
        open={confirm === "empty"}
        onOpenChange={closeConfirm}
        title="Empty the trash?"
        description={`All ${countLabel(total, "video")} in the trash and every stored file will be removed. This cannot be undone.`}
        confirmLabel="Empty trash"
        destructive
        pending={whole.isPending}
        onConfirm={() => {
          whole.mutate({ kind: "delete" }, { onSuccess: closeConfirm });
        }}
      />
      <ConfirmDialog
        open={confirm === "restore-all"}
        onOpenChange={closeConfirm}
        icon={RotateCcw}
        title="Restore everything?"
        description={`All ${countLabel(total, "video")} go back to the library and play again.`}
        confirmLabel="Restore all"
        pending={whole.isPending}
        onConfirm={() => {
          whole.mutate({ kind: "restore" }, { onSuccess: closeConfirm });
        }}
      />
    </div>
  );
}
