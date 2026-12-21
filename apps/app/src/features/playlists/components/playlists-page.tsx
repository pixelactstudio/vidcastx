import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Globe, ListVideo, Lock, Plus } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";

import type { PlaylistSummary } from "#app/features/playlists/api/playlist-queries";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { LocalDate } from "#app/components/local-date";
import { PageHeader } from "#app/components/page-header";
import { useActiveOrg } from "#app/features/organizations";
import { useCreatePlaylist } from "#app/features/playlists/api/playlist-mutations";
import { playlistsQueryOptions } from "#app/features/playlists/api/playlist-queries";
import { CreatePlaylistDialog } from "#app/features/playlists/components/create-playlist-dialog";

function PlaylistsTable({ playlists }: { playlists: PlaylistSummary[] }) {
  return (
    <div className="bg-card overflow-hidden rounded-xl border shadow-xs">
      <Table>
        <TableHeader className="bg-muted/40">
          <TableRow>
            <TableHead>Title</TableHead>
            <TableHead>Videos</TableHead>
            <TableHead>Visibility</TableHead>
            <TableHead>Updated</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {playlists.map((playlist) => (
            <TableRow key={playlist.id}>
              <TableCell className="font-medium">
                <Link
                  to="/playlists/$playlistId"
                  params={{ playlistId: playlist.id }}
                  className="underline-offset-4 hover:underline"
                >
                  {playlist.title}
                </Link>
              </TableCell>
              <TableCell className="tabular-nums">{playlist.videoCount}</TableCell>
              <TableCell>
                <span className="text-muted-foreground inline-flex items-center gap-1.5">
                  {playlist.visibility === "public" ? <Globe className="size-3.5" /> : <Lock className="size-3.5" />}
                  {playlist.visibility === "public" ? "Public" : "Private"}
                </span>
              </TableCell>
              <TableCell className="text-muted-foreground">
                <LocalDate value={playlist.updatedAt} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** The organization's playlists, and the form to create one (MKT-25). */
export function PlaylistsPage() {
  const { id: orgId } = useActiveOrg();
  const navigate = useNavigate();
  const playlists = useQuery(playlistsQueryOptions(orgId));
  const create = useCreatePlaylist();
  const [creating, setCreating] = useState(false);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Playlists"
        description="Ordered sets of videos. A public playlist has its own page and embed that play the videos in turn."
        actions={
          <Button
            onClick={() => {
              setCreating(true);
            }}
          >
            <Plus />
            Create playlist
          </Button>
        }
      />
      {playlists.isPending ? <Skeleton className="h-32 w-full max-w-3xl" /> : null}
      {playlists.isError ? (
        <ErrorState
          title="Could not load the playlists"
          error={playlists.error}
          onRetry={() => {
            void playlists.refetch();
          }}
        />
      ) : null}
      {playlists.data?.length === 0 ? (
        <EmptyState
          icon={ListVideo}
          title="No playlists yet"
          description="Create a playlist, then add videos from here or from a video's page."
        />
      ) : null}
      {playlists.data && playlists.data.length > 0 ? <PlaylistsTable playlists={playlists.data} /> : null}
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
