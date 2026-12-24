import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Rows01 } from "@untitledui/icons";

import {
  DropdownMenuCheckboxItem,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@vidcastx/ui/components/dropdown-menu";

import { useActiveOrg } from "#app/features/organizations";
import { useTogglePlaylistVideo } from "#app/features/playlists/api/playlist-mutations";
import { playlistsQueryOptions } from "#app/features/playlists/api/playlist-queries";

/** The video menu's playlists: tick one to add the video to its end, untick to take it out. */
export function PlaylistsSubmenu({ videoId }: { videoId: string }) {
  const { id: orgId } = useActiveOrg();
  const playlists = useQuery(playlistsQueryOptions(orgId, videoId));
  const toggle = useTogglePlaylistVideo(videoId);

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <Rows01 />
        Add to playlist
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="max-h-80 min-w-56 overflow-y-auto">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Add to a playlist</DropdownMenuLabel>
        </DropdownMenuGroup>
        {playlists.isPending ? <DropdownMenuItem disabled>Loading...</DropdownMenuItem> : null}
        {playlists.isLoadingError ? <DropdownMenuItem disabled>Could not load the playlists</DropdownMenuItem> : null}
        {playlists.data?.length === 0 ? <DropdownMenuItem disabled>No playlists yet</DropdownMenuItem> : null}
        {playlists.data?.map((playlist) => (
          <DropdownMenuCheckboxItem
            key={playlist.id}
            checked={playlist.containsVideo === true}
            disabled={toggle.isPending}
            onCheckedChange={(checked) => {
              toggle.mutate({ playlistId: playlist.id, add: checked });
            }}
          >
            {playlist.title}
          </DropdownMenuCheckboxItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link to="/playlists" />}>Manage playlists</DropdownMenuItem>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}
