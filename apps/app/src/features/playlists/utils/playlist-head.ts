import type { PublicPlaylistLoad } from "#app/features/playlists/api/public-playlist.functions";

/** The head of a public playlist page. The title ends with the organization's name, else the product's. */
export function playlistHead(load: PublicPlaylistLoad | undefined, productName: string, embed = false) {
  const title = load?.ok ? load.playlist.title : "Playlist not found";
  const site = (load?.ok ? load.playlist.branding.name : null) ?? productName;
  const poster = load?.ok ? load.playlist.videos[0]?.posterUrl : null;
  return {
    meta: [
      { title: `${title} · ${site}` },
      ...(load?.ok && load.playlist.description ? [{ name: "description", content: load.playlist.description }] : []),
      { property: "og:title", content: title },
      { property: "og:site_name", content: site },
      ...(poster ? [{ property: "og:image", content: poster }] : []),
      ...(embed || !load?.ok ? [{ name: "robots", content: "noindex" }] : []),
    ],
  };
}
