import type { PublicPlaylistLoad } from "#app/features/playlists/api/public-playlist.functions";

/** The head of a public playlist page. */
export function playlistHead(load: PublicPlaylistLoad | undefined, embed = false) {
  const title = load?.ok ? load.playlist.title : "Playlist not found";
  const poster = load?.ok ? load.playlist.videos[0]?.posterUrl : null;
  return {
    meta: [
      { title: `${title} · Vidcastx` },
      ...(load?.ok && load.playlist.description ? [{ name: "description", content: load.playlist.description }] : []),
      { property: "og:title", content: title },
      ...(poster ? [{ property: "og:image", content: poster }] : []),
      ...(embed || !load?.ok ? [{ name: "robots", content: "noindex" }] : []),
    ],
  };
}
