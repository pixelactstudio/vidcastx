import { escapeAttribute } from "#app/lib/share-links";

export interface PlaylistLinks {
  pageUrl: string;
  embedUrl: string;
  /** An `<iframe>` that fills the width of its container at 16:9, with room for the up-next rail below. */
  iframe: string;
}

/** The public page and embed of a playlist (`/p/:playbackId`, `/embed/p/:playbackId`). */
export function playlistLinks(appUrl: string, playbackId: string, title: string): PlaylistLinks {
  const base = appUrl.replace(/\/+$/, "");
  const id = encodeURIComponent(playbackId);
  const pageUrl = `${base}/p/${id}`;
  const embedUrl = `${base}/embed/p/${id}`;
  const iframe = `<iframe src="${escapeAttribute(embedUrl)}" title="${escapeAttribute(title)}" style="width: 100%; aspect-ratio: 16 / 9; border: 0;" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe>`;
  return { pageUrl, embedUrl, iframe };
}
