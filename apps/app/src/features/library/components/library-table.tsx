import { Link } from "@tanstack/react-router";
import { Pin01 } from "@untitledui/icons";

import type { Column } from "#app/components/data-table";
import type { FolderSummary, LibraryVideo } from "#app/features/library/types";
import type { Selection } from "#app/lib/use-selection";
import { DataTable } from "#app/components/data-table";
import { FolderGlyph } from "#app/components/folder";
import { ListRow } from "#app/components/list-row";
import { LocalDate } from "#app/components/local-date";
import { StatusBadge } from "#app/components/status-badge";
import { Thumbnail } from "#app/components/thumbnail";
import { FolderActionsMenu } from "#app/features/library/components/folder-actions-menu";
import { VideoActionsMenu } from "#app/features/library/components/video-actions-menu";
import { folderCounts } from "#app/features/library/utils/browse";
import { STATUS_LABELS } from "#app/features/videos";
import { formatDuration, formatViews } from "#app/lib/format";

type Row = { kind: "folder"; folder: FolderSummary } | { kind: "video"; video: LibraryVideo };

interface LibraryTableProps {
  /** Names the table. */
  label: string;
  folders?: readonly FolderSummary[];
  videos: readonly LibraryVideo[];
  /** Of the videos the viewer may change; without it there are no checkboxes. */
  selection?: Selection;
  /** The folder on screen, which holds the folders listed; `null` at the top. */
  parentName?: string | null;
  canEdit?: boolean;
  /** While the rows load: how many grey ones to show. */
  loading?: number;
}

function statusLabel(video: LibraryVideo) {
  const label = STATUS_LABELS[video.status];
  const percent = typeof video.progress === "number" && video.status === "processing" ? video.progress : null;
  return (
    <StatusBadge status={label} quiet data-status={video.status}>
      {percent === null ? label : `${label} ${String(percent)}%`}
    </StatusBadge>
  );
}

function FolderTile({ color, large = false }: { color: string; large?: boolean }) {
  return (
    <span
      aria-hidden
      className={
        large
          ? "bg-muted flex aspect-video w-32 shrink-0 items-center justify-center rounded-md"
          : "bg-muted flex aspect-video w-18 shrink-0 items-center justify-center rounded-sm"
      }
    >
      <FolderGlyph color={color} />
    </span>
  );
}

function NameCell({ row }: { row: Row }) {
  if (row.kind === "folder") {
    return (
      <Link
        to="/library"
        search={{ folder: row.folder.id }}
        aria-label={row.folder.name}
        className="group focus-visible:ring-ring flex min-w-0 items-center gap-3 rounded-xs outline-none focus-visible:ring-2"
      >
        <FolderTile color={row.folder.color} />
        <span className="min-w-0">
          <span className="text-foreground flex items-center gap-1.5 font-medium">
            <span className="truncate group-hover:underline">{row.folder.name}</span>
            {row.folder.pinned ? <Pin01 className="text-icon size-3 shrink-0" aria-label="Pinned" /> : null}
          </span>
          <span className="text-muted-foreground block truncate">{folderCounts(row.folder)}</span>
        </span>
      </Link>
    );
  }
  const { video } = row;
  return (
    <Link
      to="/videos/$videoId"
      params={{ videoId: video.id }}
      aria-label={video.title}
      className="group focus-visible:ring-ring flex min-w-0 items-center gap-3 rounded-xs outline-none focus-visible:ring-2"
    >
      <Thumbnail url={video.thumbnailUrl} />
      <span className="min-w-0">
        <span className="text-foreground flex items-center gap-1.5 font-medium">
          {video.pinned ? <Pin01 className="text-icon size-3 shrink-0" aria-label="Pinned" /> : null}
          <span className="truncate group-hover:underline">{video.title}</span>
        </span>
        {video.status === "failed" && video.failureReason ? (
          <span className="text-muted-foreground block truncate">{video.failureReason}</span>
        ) : null}
      </span>
    </Link>
  );
}

function PhoneRow({ row, parentName, canEdit }: { row: Row; parentName: string | null; canEdit: boolean }) {
  if (row.kind === "folder") {
    const { folder } = row;
    return (
      <ListRow
        key={folder.id}
        className="relative"
        lead={<FolderTile color={folder.color} large />}
        title={
          <Link to="/library" search={{ folder: folder.id }} className="outline-none after:absolute after:inset-0">
            {folder.name}
          </Link>
        }
        description={folderCounts(folder)}
        end={canEdit ? <FolderActionsMenu folder={folder} parentName={parentName} className="relative z-10" /> : null}
      />
    );
  }
  const { video } = row;
  const ready = video.status === "ready";
  return (
    <ListRow
      key={video.id}
      className="relative"
      lead={<Thumbnail large url={video.thumbnailUrl} duration={video.duration} />}
      title={
        <Link
          to="/videos/$videoId"
          params={{ videoId: video.id }}
          className="line-clamp-2 whitespace-normal outline-none after:absolute after:inset-0"
        >
          {video.title}
        </Link>
      }
      description={
        <span className="tabular-nums">
          {video.visibility === "private" ? "Private" : formatViews(video.views)} ·{" "}
          <LocalDate value={video.createdAt} timeToday />
        </span>
      }
      note={ready ? null : statusLabel(video)}
      end={
        <span className="relative z-10">
          <VideoActionsMenu video={video} />
        </span>
      }
    />
  );
}

/** The list view: folders first, then videos, with a checkbox per video the viewer may change. */
export function LibraryTable({
  label,
  folders = [],
  videos,
  selection,
  parentName = null,
  canEdit = false,
  loading,
}: LibraryTableProps) {
  const rows: Row[] = [
    ...folders.map((folder) => ({ kind: "folder" as const, folder })),
    ...videos.map((video) => ({ kind: "video" as const, video })),
  ];
  const video = (row: Row) => (row.kind === "video" ? row.video : null);

  const columns: Column<Row>[] = [
    { key: "name", header: "Name", className: "w-full max-w-0", cell: (row) => <NameCell row={row} /> },
    {
      key: "status",
      header: "Status",
      className: "min-w-36",
      cell: (row) => (row.kind === "video" ? statusLabel(row.video) : null),
    },
    {
      key: "duration",
      header: "Duration",
      className: "min-w-26 text-right max-lg:hidden",
      cell: (row) => {
        const item = video(row);
        if (!item) return null;
        return item.duration === null ? "–" : formatDuration(item.duration);
      },
    },
    {
      key: "views",
      header: "Views",
      className: "min-w-26 text-right max-lg:hidden",
      cell: (row) => {
        const item = video(row);
        if (!item) return null;
        return item.status === "ready" ? item.views.toLocaleString("en-US") : "–";
      },
    },
    {
      key: "visibility",
      header: "Visibility",
      className: "min-w-26 max-xl:hidden",
      cell: (row) => (row.kind === "video" ? (row.video.visibility === "public" ? "Public" : "Private") : null),
    },
    {
      key: "created",
      header: "Created",
      className: "min-w-32",
      cell: (row) => <LocalDate value={row.kind === "video" ? row.video.createdAt : row.folder.createdAt} timeToday />,
    },
    {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      className: "text-right",
      cell: (row) => {
        if (row.kind === "video") return <VideoActionsMenu video={row.video} />;
        return canEdit ? <FolderActionsMenu folder={row.folder} parentName={parentName} /> : null;
      },
    },
  ];

  return (
    <DataTable
      label={label}
      columns={columns}
      rows={rows}
      rowKey={(row) => (row.kind === "video" ? row.video.id : row.folder.id)}
      selection={selection}
      rowLabel={(row) => (row.kind === "video" ? row.video.title : row.folder.name)}
      isSelectable={(row) => row.kind === "video" && row.video.canEdit !== false}
      loading={loading}
      phone={(row) => (
        <PhoneRow
          key={row.kind === "video" ? row.video.id : row.folder.id}
          row={row}
          parentName={parentName}
          canEdit={canEdit}
        />
      )}
    />
  );
}
