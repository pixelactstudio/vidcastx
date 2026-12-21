import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MoreVertical, RotateCcw, Trash2 } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import { Checkbox } from "@vidcastx/ui/components/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";
import { cn } from "@vidcastx/ui/lib/utils";

import type { PurgeUrgency } from "#app/features/library/utils/trash";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { LocalDate } from "#app/components/local-date";
import { PageHeader } from "#app/components/page-header";
import { Spinner } from "#app/components/spinner";
import { useBulkVideoAction, useWholeTrashAction } from "#app/features/library/api/bulk-mutations";
import { Pager } from "#app/features/library/components/pager";
import { useSelection } from "#app/features/library/hooks/use-selection";
import { countLabel } from "#app/features/library/utils/browse";
import { purgeLabel, purgeUrgency, trashRetentionDays } from "#app/features/library/utils/trash";
import { organizationSettingsQueryOptions, useActiveOrg, useCanManage } from "#app/features/organizations";
import { trashQueryOptions, useDeleteVideoPermanently, useRestoreVideo, VideoThumbnail } from "#app/features/videos";
import { formatBytes, formatDuration } from "#app/lib/format";

const PAGE_SIZE = 20;

interface TrashedVideo {
  id: string;
  title: string;
  duration: number | null;
  thumbnailUrl: string | null;
  deletedAt: Date | string | null;
}

/** For owners and admins: restore, or delete for good, one trashed video. Members see the trash read-only. */
function RowActions({ video }: { video: TrashedVideo }) {
  const restore = useRestoreVideo();
  const remove = useDeleteVideoPermanently();
  const [confirming, setConfirming] = useState(false);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              className="text-quaternary"
              aria-label={`Actions for ${video.title}`}
            />
          }
        >
          <MoreVertical />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
          <DropdownMenuItem
            disabled={restore.isPending}
            onClick={() => {
              restore.mutate(video.id);
            }}
          >
            <RotateCcw />
            Restore
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onClick={() => {
              setConfirming(true);
            }}
          >
            <Trash2 />
            Delete permanently
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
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
    </>
  );
}

const URGENCY = {
  none: "",
  soon: "text-warning before:bg-warning",
  "last-day": "text-destructive before:bg-destructive",
} as const satisfies Record<PurgeUrgency, string>;

function PurgeCell({ deletedAt, now, retentionDays }: { deletedAt: Date | string; now: number; retentionDays: number }) {
  const urgency = purgeUrgency(deletedAt, now, retentionDays);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5",
        urgency !== "none" && "font-medium before:size-1.5 before:rounded-full",
        URGENCY[urgency],
      )}
    >
      {purgeLabel(deletedAt, now, retentionDays)}
    </span>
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
                variant="outline"
                className="text-destructive hover:text-destructive"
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

      {canManage && selection.count > 0 ? (
        <div
          role="toolbar"
          aria-label="Selected videos"
          className="bg-secondary flex flex-wrap items-center gap-2 rounded-lg border px-4 py-2"
        >
          <span className="text-sm font-semibold tabular-nums">{selection.count} selected</span>
          <Button variant="ghost" size="sm" onClick={selection.clear}>
            Clear
          </Button>
          {bulk.isPending ? <Spinner className="size-3.5" /> : null}
          <div className="ml-auto flex gap-2">
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                bulk.mutate({ videoIds: selection.ids, action: { kind: "restore" } }, { onSuccess: selection.clear });
              }}
            >
              <RotateCcw />
              Restore
            </Button>
            <Button
              variant="outline"
              className="text-destructive hover:text-destructive"
              disabled={busy}
              onClick={() => {
                setConfirm("delete-selected");
              }}
            >
              <Trash2 />
              Delete permanently
            </Button>
          </div>
        </div>
      ) : null}

      {videos.length > 0 ? (
        <div className="bg-card overflow-hidden rounded-xl border shadow-xs">
          <Table>
            <TableHeader>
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
                <TableHead className="hidden md:table-cell">Duration</TableHead>
                <TableHead className="hidden sm:table-cell">Trashed</TableHead>
                <TableHead className="hidden sm:table-cell">Deleted for good</TableHead>
                <TableHead className="w-10">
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
                        <span className="flex min-w-0 flex-col gap-0.5">
                          <span className="text-foreground truncate">{video.title}</span>
                          <span className="text-quaternary truncate font-mono text-xs font-normal">{video.id}</span>
                        </span>
                      </span>
                    </TableCell>
                    <TableCell className="hidden font-mono text-xs tabular-nums md:table-cell">
                      {formatDuration(video.duration)}
                    </TableCell>
                    <TableCell className="text-muted-foreground hidden sm:table-cell">
                      <LocalDate value={video.deletedAt} />
                    </TableCell>
                    <TableCell className="text-muted-foreground hidden sm:table-cell">
                      {video.deletedAt ? (
                        <PurgeCell deletedAt={video.deletedAt} now={now} retentionDays={retentionDays} />
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell>
                      {canManage ? <RowActions video={video} /> : null}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          {total > PAGE_SIZE ? (
            <Pager page={page} limit={PAGE_SIZE} total={total} onPageChange={setPage} className="border-t" />
          ) : null}
        </div>
      ) : null}

      {total > 0 ? (
        <p className="text-muted-foreground text-sm tabular-nums">
          {countLabel(total, "video")}
          {storedBytes > 0 ? ` · ${formatBytes(storedBytes)} of stored files` : null}
        </p>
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
