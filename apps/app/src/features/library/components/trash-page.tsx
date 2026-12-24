import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { DotsVertical, ReverseLeft, Trash01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";
import { Pagination } from "@vidcastx/ui/components/pagination";
import { cn } from "@vidcastx/ui/lib/utils";

import type { Column } from "#app/components/data-table";
import { BulkBar } from "#app/components/bulk-bar";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { DataTable } from "#app/components/data-table";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { ListRow } from "#app/components/list-row";
import { LocalDate } from "#app/components/local-date";
import { PageHeader } from "#app/components/page-header";
import { Thumbnail } from "#app/components/thumbnail";
import { useBulkVideoAction, useWholeTrashAction } from "#app/features/library/api/bulk-mutations";
import { countLabel } from "#app/features/library/utils/browse";
import { pageRangeLabel } from "#app/features/library/utils/library-view";
import { organizationSettingsQueryOptions, useActiveOrg, useCanManage } from "#app/features/organizations";
import { trashQueryOptions, useDeleteVideoPermanently, useRestoreVideo } from "#app/features/videos";
import { formatBytes, formatDuration } from "#app/lib/format";
import { isLastDay, purgeLabel, trashRetentionDays } from "#app/lib/trash";
import { useSelection } from "#app/lib/use-selection";

const PAGE_SIZE = 20;

interface TrashedVideo {
  id: string;
  title: string;
  duration: number | null;
  thumbnailUrl: string | null;
  deletedAt: Date | string | null;
  /** When the purge deletes it; `null` when nothing does. */
  deletesAt: Date | string | null;
}

/** "Delete for good?", for one row. */
function DeleteDialog({ video, onOpenChange }: { video: TrashedVideo; onOpenChange: (open: boolean) => void }) {
  const remove = useDeleteVideoPermanently();
  return (
    <ConfirmDialog
      open
      onOpenChange={onOpenChange}
      title={`Delete “${video.title}”?`}
      description="The video and every file of it are removed for good. This cannot be undone."
      confirmLabel="Delete permanently"
      destructive
      pending={remove.isPending}
      onConfirm={() => {
        remove.mutate(video.id, {
          onSuccess: () => {
            onOpenChange(false);
          },
        });
      }}
    />
  );
}

/** For owners and admins: restore, or delete for good, one trashed video. */
function RowActions({ video }: { video: TrashedVideo }) {
  const restore = useRestoreVideo();
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="flex items-center justify-end gap-2">
      <Button
        variant="outline"
        size="xs"
        aria-label={`Restore ${video.title}`}
        disabled={restore.isPending}
        onClick={() => {
          restore.mutate(video.id);
        }}
      >
        Restore
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Delete ${video.title} permanently`}
        onClick={() => {
          setConfirming(true);
        }}
      >
        <Trash01 />
      </Button>
      {confirming ? <DeleteDialog video={video} onOpenChange={setConfirming} /> : null}
    </div>
  );
}

/** The same two actions behind a menu, for a phone's row. */
function RowMenu({ video }: { video: TrashedVideo }) {
  const restore = useRestoreVideo();
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${video.title}`} />}
        >
          <DotsVertical />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            disabled={restore.isPending}
            onClick={() => {
              restore.mutate(video.id);
            }}
          >
            <ReverseLeft />
            Restore
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onClick={() => {
              setConfirming(true);
            }}
          >
            <Trash01 />
            Delete permanently
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {confirming ? <DeleteDialog video={video} onOpenChange={setConfirming} /> : null}
    </>
  );
}

function trashColumns(now: number, canManage: boolean): Column<TrashedVideo>[] {
  const columns: Column<TrashedVideo>[] = [
    {
      key: "name",
      header: "Name",
      className: "w-full max-w-0",
      cell: (video) => (
        <span className="flex min-w-0 items-center gap-3">
          <Thumbnail url={video.thumbnailUrl} className="grayscale" />
          <span className="text-foreground truncate font-medium">{video.title}</span>
        </span>
      ),
    },
    {
      key: "duration",
      header: "Duration",
      className: "xl:min-w-26 text-right max-lg:hidden",
      cell: (video) => (video.duration === null ? "–" : formatDuration(video.duration)),
    },
    {
      key: "trashed",
      header: "Trashed",
      className: "xl:min-w-36",
      cell: (video) => <LocalDate value={video.deletedAt} timeToday />,
    },
    {
      key: "deletes",
      header: "Deleted for good",
      className: "xl:min-w-42",
      cell: (video) => (
        <span className={cn(isLastDay(video.deletesAt, now) && "text-destructive font-medium")}>
          {purgeLabel(video.deletesAt, now)}
        </span>
      ),
    },
  ];
  if (canManage)
    columns.push({
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      cell: (video) => <RowActions video={video} />,
    });
  return columns;
}

/** `Deleted in 29 days`, `Deleted tomorrow`: the countdown as a phone's row says it. */
function phoneCountdown(video: TrashedVideo, now: number): string {
  if (video.deletesAt === null) return "Not scheduled for deletion";
  const label = purgeLabel(video.deletesAt, now);
  return `Deleted ${label.charAt(0).toLowerCase()}${label.slice(1)}`;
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
  const storedBytes = trash.data?.storedBytes ?? 0;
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
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Trash"
        description={
          canManage
            ? `Videos in the trash do not play. They are deleted for good ${String(retentionDays)} days after they were trashed.`
            : `Videos in the trash do not play. They are deleted for good after ${String(retentionDays)} days. Owners and admins can restore them or delete them sooner.`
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
                <ReverseLeft />
                Restore all
              </Button>
              <Button
                variant="destructive-outline"
                disabled={busy}
                onClick={() => {
                  setConfirm("empty");
                }}
              >
                <Trash01 />
                Empty trash
              </Button>
            </>
          ) : undefined
        }
      />

      {trash.isError && !trash.data ? (
        <ErrorState
          title="The trash could not be loaded"
          description="The server did not answer. Try again in a moment."
          error={trash.error}
          onRetry={() => {
            void trash.refetch();
          }}
        />
      ) : null}
      {trash.data && videos.length === 0 && page === 1 ? (
        <EmptyState icon={Trash01} title="The trash is empty" description="Videos you trash show up here." />
      ) : null}

      {trash.isPending || videos.length > 0 ? (
        <DataTable
          label="Trash"
          columns={trashColumns(now, canManage)}
          rows={videos}
          rowKey={(video) => video.id}
          selection={canManage ? selection : undefined}
          rowLabel={(video) => video.title}
          loading={trash.isPending ? 6 : undefined}
          phone={(video) => (
            <ListRow
              key={video.id}
              lead={<Thumbnail url={video.thumbnailUrl} className="grayscale" />}
              title={<span className="line-clamp-2 whitespace-normal">{video.title}</span>}
              description={
                <span className={cn(isLastDay(video.deletesAt, now) && "text-destructive")}>
                  {phoneCountdown(video, now)}
                </span>
              }
              end={canManage ? <RowMenu video={video} /> : null}
            />
          )}
        />
      ) : null}

      {total > PAGE_SIZE ? (
        <Pagination
          summary={`${pageRangeLabel(page, PAGE_SIZE, total)} videos`}
          onPrevious={
            page > 1
              ? () => {
                  setPage(page - 1);
                }
              : undefined
          }
          onNext={
            page * PAGE_SIZE < total
              ? () => {
                  setPage(page + 1);
                }
              : undefined
          }
        />
      ) : null}

      {total > 0 ? (
        <p className="text-muted-foreground text-sm tabular-nums">
          {countLabel(total, "video")}
          {storedBytes > 0 ? ` · ${formatBytes(storedBytes)} of stored files` : null}
        </p>
      ) : null}

      {canManage ? (
        <BulkBar count={selection.count} pending={bulk.isPending} onClear={selection.clear}>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => {
              bulk.mutate({ videoIds: selection.ids, action: { kind: "restore" } }, { onSuccess: selection.clear });
            }}
          >
            Restore
          </Button>
          <Button
            variant="destructive-outline"
            disabled={busy}
            onClick={() => {
              setConfirm("delete-selected");
            }}
          >
            Delete permanently
          </Button>
        </BulkBar>
      ) : null}

      <ConfirmDialog
        open={confirm === "delete-selected"}
        onOpenChange={closeConfirm}
        title={`Delete ${countLabel(selection.count, "video")} for good?`}
        description="The videos and every file of them are removed. This cannot be undone."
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
        description={`All ${countLabel(total, "video")} in the trash and every file of them are removed. This cannot be undone.`}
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
