import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ListVideo, Plus } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { useActiveOrg } from "#app/features/organizations";
import { useCreatePlaylist } from "#app/features/playlists/api/playlist-mutations";
import { playlistsQueryOptions } from "#app/features/playlists/api/playlist-queries";
import { PlaylistCard } from "#app/features/playlists/components/playlist-card";
import { CreatePlaylistDialog } from "#app/features/playlists/components/create-playlist-dialog";

const GRID = "grid gap-x-5 gap-y-8 sm:grid-cols-2 xl:grid-cols-3";

/** The organization's playlists, and the form to create one (MKT-25). */
export function PlaylistsPage() {
  const { id: orgId } = useActiveOrg();
  const navigate = useNavigate();
  const playlists = useQuery(playlistsQueryOptions(orgId));
  const create = useCreatePlaylist();
  const [creating, setCreating] = useState(false);

  return (
    <div className="flex flex-col gap-6">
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
      {playlists.isPending ? (
        <div className={GRID}>
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={index} className="aspect-video w-full rounded-lg" />
          ))}
        </div>
      ) : null}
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
      {playlists.data && playlists.data.length > 0 ? (
        <ul aria-label="Playlists" className={GRID}>
          {playlists.data.map((playlist) => (
            <PlaylistCard key={playlist.id} playlist={playlist} />
          ))}
        </ul>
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
