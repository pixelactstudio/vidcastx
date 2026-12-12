export interface ShareLinks {
  watchUrl: string;
  embedUrl: string;
  /** A fixed-size `<iframe>` (640 by 360, or the video's shape within it). */
  iframe: string;
  /** An `<iframe>` that fills the width of its container and keeps the video's shape. */
  responsiveIframe: string;
}

/** What the snippets say about the video: its title (the frame's accessible name) and shape. */
export interface ShareVideo {
  title?: string | null;
  /** Such as `16:9`. */
  aspectRatio?: string | null;
}

const IFRAME_ALLOW = "autoplay; fullscreen; picture-in-picture";
const DEFAULT_RATIO = "16 / 9";

/** Escapes text for a double-quoted HTML attribute. */
export function escapeAttribute(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

/** `16:9` as CSS `16 / 9`; 16 / 9 when the ratio is missing or unreadable. */
export function cssRatio(aspectRatio: string | null | undefined): string {
  const match = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(aspectRatio ?? "");
  return match && Number(match[1]) > 0 && Number(match[2]) > 0 ? `${match[1]} / ${match[2]}` : DEFAULT_RATIO;
}

/** An embed `<iframe>`: titled for screen readers, lazy, borderless (no obsolete `frameborder`). */
export function iframeHtml(src: string, title: string | null | undefined, size: string): string {
  const trimmed = title?.trim() ?? "";
  const name = escapeAttribute(trimmed === "" ? "Video player" : trimmed);
  return `<iframe src="${src}" title="${name}" ${size} loading="lazy" allow="${IFRAME_ALLOW}" allowfullscreen></iframe>`;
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

/** Public watch page, embed page and the `<iframe>` snippets for a playback ID. */
export function buildShareLinks(appUrl: string, playbackId: string, video: ShareVideo = {}): ShareLinks {
  const base = trimTrailingSlashes(appUrl);
  const id = encodeURIComponent(playbackId);
  const watchUrl = `${base}/v/${id}`;
  const embedUrl = `${base}/embed/${id}`;
  const iframe = iframeHtml(embedUrl, video.title, 'width="640" height="360" style="border:0"');
  const responsiveIframe = iframeHtml(
    embedUrl,
    video.title,
    `style="border:0;width:100%;height:auto;aspect-ratio:${cssRatio(video.aspectRatio)}"`,
  );
  return { watchUrl, embedUrl, iframe, responsiveIframe };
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
