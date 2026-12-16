import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ListPlus } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";

import { useActiveOrg } from "#app/features/organizations";
import { useTogglePlaylistVideo } from "#app/features/playlists/api/playlist-mutations";
import { playlistsQueryOptions } from "#app/features/playlists/api/playlist-queries";

/** The video page's "Playlists" menu: tick a playlist to add the video to its end, untick to take it out. */
export function AddToPlaylistMenu({ videoId }: { videoId: string }) {
  const { id: orgId } = useActiveOrg();
  const playlists = useQuery(playlistsQueryOptions(orgId, videoId));
  const toggle = useTogglePlaylistVideo(videoId);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size="sm" disabled={toggle.isPending} />}>
        <ListPlus />
        Playlists
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-80 min-w-56 overflow-y-auto">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Add to a playlist</DropdownMenuLabel>
          {playlists.isPending ? <DropdownMenuItem disabled>Loading...</DropdownMenuItem> : null}
          {playlists.isError ? <DropdownMenuItem disabled>Could not load the playlists</DropdownMenuItem> : null}
          {playlists.data?.length === 0 ? <DropdownMenuItem disabled>No playlists yet</DropdownMenuItem> : null}
          {playlists.data?.map((playlist) => (
            <DropdownMenuCheckboxItem
              key={playlist.id}
              checked={playlist.containsVideo === true}
              onCheckedChange={(checked) => {
                toggle.mutate({ playlistId: playlist.id, add: checked });
              }}
            >
              {playlist.title}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link to="/playlists" />}>Manage playlists</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
