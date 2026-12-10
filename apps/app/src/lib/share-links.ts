export interface ShareLinks {
  watchUrl: string;
  embedUrl: string;
  iframe: string;
}

/**
 * The CDN build of `@vidcastx/player`, which registers `<vidcastx-player>`
 * from one script tag. The major-version range follows the published 0.x
 * releases until the player reaches 1.0.
 */
export const PLAYER_SCRIPT_URL = "https://cdn.jsdelivr.net/npm/@vidcastx/player@0/dist/cdn/vidcastx-player.js";

function trimTrailingSlashes(url: string): string {
  return url.replace(/\/+$/, "");
}

/** Public watch page, embed page and the `<iframe>` snippet for a playback ID. */
export function buildShareLinks(appUrl: string, playbackId: string): ShareLinks {
  const base = trimTrailingSlashes(appUrl);
  const id = encodeURIComponent(playbackId);
  const watchUrl = `${base}/v/${id}`;
  const embedUrl = `${base}/embed/${id}`;
  const iframe = `<iframe src="${embedUrl}" width="640" height="360" frameborder="0" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe>`;
  return { watchUrl, embedUrl, iframe };
}

/** The web-component snippet: the player's script tag and a `<vidcastx-player>` pointed at the API. */
export function buildPlayerSnippet(apiUrl: string, playbackId: string): string {
  const api = trimTrailingSlashes(apiUrl);
  return [
    `<script src="${PLAYER_SCRIPT_URL}"></script>`,
    `<vidcastx-player playback-id="${encodeURIComponent(playbackId)}" api-url="${api}"></vidcastx-player>`,
  ].join("\n");
}

/** A watch or embed URL that carries a playback token, for a private video. */
export function withToken(url: string, token: string): string {
  return `${url}?token=${encodeURIComponent(token)}`;
}
