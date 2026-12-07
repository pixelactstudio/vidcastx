export interface ShareLinks {
  watchUrl: string;
  embedUrl: string;
  iframe: string;
}

/** Public watch page, embed page and the `<iframe>` snippet for a playback ID. */
export function buildShareLinks(appUrl: string, playbackId: string): ShareLinks {
  const base = appUrl.replace(/\/+$/, "");
  const id = encodeURIComponent(playbackId);
  const watchUrl = `${base}/v/${id}`;
  const embedUrl = `${base}/embed/${id}`;
  const iframe = `<iframe src="${embedUrl}" width="640" height="360" frameborder="0" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe>`;
  return { watchUrl, embedUrl, iframe };
}
