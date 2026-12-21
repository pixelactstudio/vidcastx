import { Link } from "@tanstack/react-router";
import { Folder as FolderIcon, Globe, Lock, Pin } from "lucide-react";

import { Checkbox } from "@vidcastx/ui/components/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";

import type { Selection } from "#app/features/library/hooks/use-selection";
import type { FolderSummary, LibraryVideo } from "#app/features/library/types";
import { LocalDate } from "#app/components/local-date";
import { FolderActionsMenu } from "#app/features/library/components/folder-actions-menu";
import { VideoActionsMenu } from "#app/features/library/components/video-actions-menu";
import { countLabel } from "#app/features/library/utils/browse";
import { VideoStatusBadge, VideoThumbnail } from "#app/features/videos";
import { formatDuration } from "#app/lib/format";

interface LibraryTableProps {
  folders?: FolderSummary[];
  videos: LibraryVideo[];
  selection: Selection;
}

function VisibilityCell({ visibility }: { visibility: "public" | "private" }) {
  return (
    <span className="text-muted-foreground inline-flex items-center gap-1.5">
      {visibility === "public" ? <Globe className="size-3.5" /> : <Lock className="size-3.5" />}
      {visibility === "public" ? "Public" : "Private"}
    </span>
  );
}

/** The list view: folders first, then videos, with a checkbox per video for bulk actions. */
export function LibraryTable({ folders = [], videos, selection }: LibraryTableProps) {
  const some = selection.count > 0 && !selection.allSelected;

  return (
    <div className="bg-card overflow-hidden rounded-xl border shadow-xs">
      <Table>
        <TableHeader className="bg-muted/40">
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
            <TableHead>Name</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="hidden text-right md:table-cell">Duration</TableHead>
            <TableHead className="hidden text-right md:table-cell">Views</TableHead>
            <TableHead className="hidden sm:table-cell">Visibility</TableHead>
            <TableHead className="hidden sm:table-cell">Created</TableHead>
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
                <Link to="/library" search={{ folder: folder.id }} className="flex items-center gap-3 font-medium">
                  <span
                    aria-hidden
                    className="flex aspect-video w-16 shrink-0 items-center justify-center"
                    style={{ backgroundColor: `${folder.color}1f`, color: folder.color }}
                  >
                    <FolderIcon className="size-4" fill="currentColor" fillOpacity={0.25} />
                  </span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate hover:underline">{folder.name}</span>
                      {folder.pinned ? <Pin className="text-muted-foreground size-3" aria-label="Pinned" /> : null}
                    </span>
                    <span className="text-muted-foreground block text-xs font-normal">
                      {countLabel(folder.videoCount, "video")} · {countLabel(folder.subfolderCount, "folder")}
                    </span>
                  </span>
                </Link>
              </TableCell>
              <TableCell className="text-muted-foreground">Folder</TableCell>
              <TableCell className="hidden md:table-cell" />
              <TableCell className="hidden md:table-cell" />
              {/* Folders change only how the library is arranged: each video has its own visibility. */}
              <TableCell className="hidden sm:table-cell" />
              <TableCell className="text-muted-foreground hidden sm:table-cell">
                <LocalDate value={folder.createdAt} />
              </TableCell>
              <TableCell>
                <FolderActionsMenu folder={folder} />
              </TableCell>
            </TableRow>
          ))}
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
                  <Link
                    to="/videos/$videoId"
                    params={{ videoId: video.id }}
                    className="flex items-center gap-3 font-medium"
                  >
                    <VideoThumbnail url={video.thumbnailUrl} className="w-16" />
                    <span className="flex min-w-0 items-center gap-1.5">
                      {video.pinned ? (
                        <Pin className="text-muted-foreground size-3 shrink-0" aria-label="Pinned" />
                      ) : null}
                      <span className="truncate hover:underline">{video.title}</span>
                    </span>
                  </Link>
                </TableCell>
                <TableCell>
                  <VideoStatusBadge status={video.status} />
                </TableCell>
                <TableCell className="hidden text-right tabular-nums md:table-cell">
                  {formatDuration(video.duration)}
                </TableCell>
                <TableCell className="hidden text-right tabular-nums md:table-cell">
                  {video.views.toLocaleString("en-US")}
                </TableCell>
                <TableCell className="hidden sm:table-cell">
                  <VisibilityCell visibility={video.visibility} />
                </TableCell>
                <TableCell className="text-muted-foreground hidden sm:table-cell">
                  <LocalDate value={video.createdAt} />
                </TableCell>
                <TableCell>
                  <VideoActionsMenu video={video} alwaysVisible />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
