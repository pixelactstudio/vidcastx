import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { PlusSquare, Rows01 } from "@untitledui/icons";

import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@vidcastx/ui/components/dropdown-menu";

import { useActiveOrg } from "#app/features/organizations";
import { useAddToPlaylist } from "#app/features/playlists/api/playlist-mutations";
import { playlistsQueryOptions } from "#app/features/playlists/api/playlist-queries";

interface AddVideosToPlaylistSubmenuProps {
  videoIds: readonly string[];
  onAdded: () => void;
}

/** Adds several videos to the end of one playlist (the selection bar's menu). */
export function AddVideosToPlaylistSubmenu({ videoIds, onAdded }: AddVideosToPlaylistSubmenuProps) {
  const { id: orgId } = useActiveOrg();
  const playlists = useQuery(playlistsQueryOptions(orgId));
  const add = useAddToPlaylist();

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <PlusSquare />
        Add to playlist
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="max-h-80 min-w-56 overflow-y-auto">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Playlists</DropdownMenuLabel>
          {playlists.isPending ? <DropdownMenuItem disabled>Loading...</DropdownMenuItem> : null}
          {playlists.isLoadingError ? <DropdownMenuItem disabled>Could not load the playlists</DropdownMenuItem> : null}
          {playlists.data?.length === 0 ? <DropdownMenuItem disabled>No playlists yet</DropdownMenuItem> : null}
          {playlists.data?.map((playlist) => (
            <DropdownMenuItem
              key={playlist.id}
              disabled={add.isPending}
              onClick={() => {
                add.mutate({ playlistId: playlist.id, videoIds }, { onSuccess: onAdded });
              }}
            >
              <Rows01 />
              {playlist.title}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link to="/playlists" />}>Manage playlists</DropdownMenuItem>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}
