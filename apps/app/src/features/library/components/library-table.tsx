import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Folder, Globe01, Lock01, Pin01 } from "@untitledui/icons";

import { Checkbox } from "@vidcastx/ui/components/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";

import type { FolderSummary, LibraryVideo } from "#app/features/library/types";
import type { Selection } from "#app/lib/use-selection";
import { LocalDate } from "#app/components/local-date";
import { Thumbnail } from "#app/components/thumbnail";
import { FolderActionsMenu } from "#app/features/library/components/folder-actions-menu";
import { VideoActionsMenu } from "#app/features/library/components/video-actions-menu";
import { folderCounts } from "#app/features/library/utils/browse";
import { VideoStatusBadge } from "#app/features/videos";
import { formatDuration } from "#app/lib/format";

interface LibraryTableProps {
  folders?: FolderSummary[];
  videos: LibraryVideo[];
  selection: Selection;
  /** Under the rows, inside the panel: paging. */
  footer?: ReactNode;
}

function AccessCell({ visibility }: { visibility: "public" | "private" }) {
  const Icon = visibility === "public" ? Globe01 : Lock01;
  return (
    <span className="inline-flex items-center gap-1.5">
      <Icon className="text-quaternary size-4" aria-hidden />
      {visibility === "public" ? "Public" : "Signed"}
    </span>
  );
}

const MONO = "font-mono text-xs tabular-nums";

/** The list view: folders first, then videos, with a checkbox per video for bulk actions. */
export function LibraryTable({ folders = [], videos, selection, footer }: LibraryTableProps) {
  const some = selection.count > 0 && !selection.allSelected;

  return (
    <div className="bg-card overflow-hidden rounded-xl border shadow-xs">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-10">
              <Checkbox
                aria-label="Select all videos"
                checked={selection.allSelected}
                indeterminate={some}
                disabled={videos.length === 0}
                onCheckedChange={(checked) => {
                  selection.setAll(checked);
                }}
              />
            </TableHead>
            <TableHead>Title</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="hidden md:table-cell">Duration</TableHead>
            <TableHead className="hidden md:table-cell">Views</TableHead>
            <TableHead className="hidden sm:table-cell">Access</TableHead>
            <TableHead className="hidden sm:table-cell">Added</TableHead>
            <TableHead className="w-10">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {folders.map((folder) => (
            <TableRow key={folder.id}>
              <TableCell />
              <TableCell>
                <Link to="/library" search={{ folder: folder.id }} className="group flex items-center gap-3">
                  <span
                    aria-hidden
                    className="bg-secondary flex aspect-video w-16 shrink-0 items-center justify-center rounded-md border"
                    style={{ color: folder.color }}
                  >
                    <Folder className="size-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="text-foreground flex items-center gap-1.5 font-medium">
                      <span className="truncate group-hover:underline">{folder.name}</span>
                      {folder.pinned ? <Pin01 className="text-quaternary size-3" aria-label="Pinned" /> : null}
                    </span>
                    <span className="text-muted-foreground block text-xs">{folderCounts(folder)}</span>
                  </span>
                </Link>
              </TableCell>
              <TableCell>Folder</TableCell>
              <TableCell className="hidden md:table-cell" />
              <TableCell className="hidden md:table-cell" />
              {/* Folders change only how the library is arranged: each video has its own visibility. */}
              <TableCell className="hidden sm:table-cell" />
              <TableCell className="hidden sm:table-cell">
                <LocalDate value={folder.createdAt} />
              </TableCell>
              <TableCell>
                <FolderActionsMenu folder={folder} className="text-quaternary" />
              </TableCell>
            </TableRow>
          ))}
          {videos.map((video) => {
            const selected = selection.isSelected(video.id);
            const playable = video.status === "ready";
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
                  <Link
                    to="/videos/$videoId"
                    params={{ videoId: video.id }}
                    aria-label={video.title}
                    className="group flex items-center gap-3"
                  >
                    <Thumbnail url={video.thumbnailUrl} className="w-16" />
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-foreground flex items-center gap-1.5 font-medium">
                        {video.pinned ? (
                          <Pin01 className="text-quaternary size-3 shrink-0" aria-label="Pinned" />
                        ) : null}
                        <span className="truncate group-hover:underline">{video.title}</span>
                      </span>
                      <span className="text-quaternary truncate font-mono text-xs">{video.id}</span>
                    </span>
                  </Link>
                </TableCell>
                <TableCell>
                  <VideoStatusBadge status={video.status} />
                </TableCell>
                <TableCell className={`hidden md:table-cell ${MONO}`}>
                  {playable ? formatDuration(video.duration) : "—"}
                </TableCell>
                <TableCell className={`hidden md:table-cell ${MONO}`}>
                  {playable ? video.views.toLocaleString("en-US") : "—"}
                </TableCell>
                <TableCell className="hidden sm:table-cell">
                  <AccessCell visibility={video.visibility} />
                </TableCell>
                <TableCell className="hidden sm:table-cell">
                  <LocalDate value={video.createdAt} />
                </TableCell>
                <TableCell>
                  <VideoActionsMenu video={video} />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      {footer}
    </div>
  );
}
