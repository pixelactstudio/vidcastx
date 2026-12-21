import type { ReactElement } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ListVideo } from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";

import { useActiveOrg } from "#app/features/organizations";
import { useAddToPlaylist } from "#app/features/playlists/api/playlist-mutations";
import { playlistsQueryOptions } from "#app/features/playlists/api/playlist-queries";

interface AddVideosToPlaylistMenuProps {
  videoIds: readonly string[];
  trigger: ReactElement;
  onAdded: () => void;
}

/** Adds several videos to the end of one playlist (the library's selection bar). */
export function AddVideosToPlaylistMenu({ videoIds, trigger, onAdded }: AddVideosToPlaylistMenuProps) {
  const { id: orgId } = useActiveOrg();
  const playlists = useQuery(playlistsQueryOptions(orgId));
  const add = useAddToPlaylist();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={trigger} />
      <DropdownMenuContent align="center" side="top" className="max-h-80 min-w-56 overflow-y-auto">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Playlists</DropdownMenuLabel>
          {playlists.isPending ? <DropdownMenuItem disabled>Loading...</DropdownMenuItem> : null}
          {playlists.isError ? <DropdownMenuItem disabled>Could not load the playlists</DropdownMenuItem> : null}
          {playlists.data?.length === 0 ? <DropdownMenuItem disabled>No playlists yet</DropdownMenuItem> : null}
          {playlists.data?.map((playlist) => (
            <DropdownMenuItem
              key={playlist.id}
              disabled={add.isPending}
              onClick={() => {
                add.mutate({ playlistId: playlist.id, videoIds }, { onSuccess: onAdded });
              }}
            >
              <ListVideo />
              {playlist.title}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link to="/playlists" />}>Manage playlists</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
