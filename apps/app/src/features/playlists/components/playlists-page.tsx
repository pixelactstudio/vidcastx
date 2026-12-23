import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronRight, Plus, Rows01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";

import type { Column } from "#app/components/data-table";
import type { PlaylistSummary } from "#app/features/playlists/api/playlist-queries";
import { DataTable } from "#app/components/data-table";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { IconTile } from "#app/components/icon-tile";
import { ListRow } from "#app/components/list-row";
import { LocalDate } from "#app/components/local-date";
import { PageHeader } from "#app/components/page-header";
import { useActiveOrg, useCanEdit } from "#app/features/organizations";
import { useCreatePlaylist } from "#app/features/playlists/api/playlist-mutations";
import { playlistsQueryOptions } from "#app/features/playlists/api/playlist-queries";
import { CreatePlaylistDialog } from "#app/features/playlists/components/create-playlist-dialog";
import { formatLength } from "#app/lib/format";
import { useIsPhone } from "#app/lib/use-media-query";

const visibilityName = (playlist: PlaylistSummary) => (playlist.visibility === "public" ? "Public" : "Private");

const videoCountLabel = (count: number) => `${count.toLocaleString("en-US")} ${count === 1 ? "video" : "videos"}`;

const COLUMNS: Column<PlaylistSummary>[] = [
  {
    key: "title",
    header: "Title",
    className: "w-full max-w-0",
    cell: (playlist) => (
      <Link
        to="/playlists/$playlistId"
        params={{ playlistId: playlist.id }}
        aria-label={playlist.title}
        className="group focus-visible:ring-ring flex min-w-0 items-center gap-3 rounded-xs outline-none focus-visible:ring-2"
      >
        <Rows01 className="text-icon size-5 shrink-0" aria-hidden />
        <span className="min-w-0">
          <span className="text-foreground block truncate font-medium group-hover:underline">{playlist.title}</span>
          {playlist.description ? (
            <span className="text-muted-foreground block truncate">{playlist.description}</span>
          ) : null}
        </span>
      </Link>
    ),
  },
  {
    key: "videos",
    header: "Videos",
    className: "min-w-24 text-right",
    cell: (playlist) => (
      <span className="flex flex-col">
        <span>{playlist.videoCount.toLocaleString("en-US")}</span>
        {playlist.duration > 0 ? (
          <span className="text-muted-foreground text-xs">{formatLength(playlist.duration)}</span>
        ) : null}
      </span>
    ),
  },
  { key: "visibility", header: "Visibility", className: "xl:min-w-36", cell: visibilityName },
  {
    key: "updated",
    header: "Updated",
    className: "xl:min-w-30",
    cell: (playlist) => <LocalDate value={playlist.updatedAt} timeToday />,
  },
];

function phoneRow(playlist: PlaylistSummary) {
  return (
    <ListRow
      key={playlist.id}
      className="relative"
      lead={<IconTile icon={Rows01} />}
      title={
        <Link
          to="/playlists/$playlistId"
          params={{ playlistId: playlist.id }}
          className="outline-none after:absolute after:inset-0"
        >
          {playlist.title}
        </Link>
      }
      description={
        <span className="tabular-nums">
          {videoCountLabel(playlist.videoCount)} · {visibilityName(playlist)} ·{" "}
          <LocalDate value={playlist.updatedAt} timeToday />
        </span>
      }
      end={<ChevronRight className="text-icon size-4" aria-hidden />}
    />
  );
}

/** The organization's playlists, and the form to create one (MKT-25). */
export function PlaylistsPage() {
  const { id: orgId } = useActiveOrg();
  const canEdit = useCanEdit();
  const navigate = useNavigate();
  const playlists = useQuery(playlistsQueryOptions(orgId));
  const create = useCreatePlaylist();
  const [creating, setCreating] = useState(false);
  const none = playlists.data?.length === 0;
  // A phone keeps one short button beside the title.
  const phone = useIsPhone();

  const openCreate = () => {
    setCreating(true);
  };

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Playlists"
        description={
          phone
            ? undefined
            : "Ordered sets of videos. A public playlist has its own page and embed that play the videos in turn."
        }
        actions={
          none || !canEdit ? undefined : (
            <Button onClick={openCreate}>
              <Plus />
              {phone ? "Create" : "Create playlist"}
            </Button>
          )
        }
        inlineActions
      />
      {playlists.isError && !playlists.data ? (
        <ErrorState
          title="The playlists could not be loaded"
          description="The server did not answer. Try again in a moment."
          error={playlists.error}
          onRetry={() => {
            void playlists.refetch();
          }}
        />
      ) : null}
      {none ? (
        <EmptyState
          icon={Rows01}
          title="No playlists yet"
          description={canEdit ? "Create one, then put videos in it." : "The playlists of your team show up here."}
        >
          {canEdit ? <Button onClick={openCreate}>Create playlist</Button> : null}
        </EmptyState>
      ) : null}
      {playlists.isPending || (playlists.data && !none) ? (
        <DataTable
          label="Playlists"
          columns={COLUMNS}
          rows={playlists.data ?? []}
          rowKey={(playlist) => playlist.id}
          loading={playlists.isPending ? 6 : undefined}
          phone={phoneRow}
        />
      ) : null}
      <CreatePlaylistDialog
        open={creating}
        onOpenChange={setCreating}
        onCreate={async (body) => {
          const playlist = await create.mutateAsync(body);
          void navigate({ to: "/playlists/$playlistId", params: { playlistId: playlist.id } });
        }}
      />
    </div>
  );
}
