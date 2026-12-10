import type { PlaybackInfo, PlaybackLoad } from "#app/features/watch/api/playback.functions";
import { embedSize } from "#app/features/watch/utils/embed-size";
import { FAILURE_COPY } from "#app/features/watch/utils/playback-load";
import { buildShareLinks } from "#app/lib/share-links";

type Meta = Record<string, string>;
type HeadLink = Record<string, string>;

/** The address of the page the head is for, which link cards need to point at the embed. */
export interface LinkCardSource {
  /** The app's public URL (`VITE_APP_URL`). */
  appUrl: string;
  /** The `?token=` of the link. A link with a token is for a private video, which gets no card. */
  token: string | undefined;
}

const DESCRIPTION_MAX = 200;

function shorten(text: string): string {
  return text.length > DESCRIPTION_MAX ? `${text.slice(0, DESCRIPTION_MAX - 1)}…` : text;
}

function linkCard(playback: PlaybackInfo, appUrl: string): { meta: Meta[]; links: HeadLink[] } {
  const { watchUrl, embedUrl } = buildShareLinks(appUrl, playback.playbackId);
  const { width, height } = embedSize(playback.aspectRatio);
  const oembedHref = `${appUrl.replace(/\/+$/, "")}/oembed?${new URLSearchParams({ url: watchUrl, format: "json" })}`;
  return {
    meta: [
      { property: "og:video", content: embedUrl },
      { property: "og:video:type", content: "text/html" },
      { property: "og:video:width", content: String(width) },
      { property: "og:video:height", content: String(height) },
      { name: "twitter:card", content: "player" },
      { name: "twitter:player", content: embedUrl },
      { name: "twitter:player:width", content: String(width) },
      { name: "twitter:player:height", content: String(height) },
    ],
    links: [{ rel: "alternate", type: "application/json+oembed", href: oembedHref, title: playback.title }],
  };
}

/**
 * Document title and social preview tags for a public page. The poster is
 * the `og:image`. Unplayable videos are kept out of search engines. With
 * `source`, a public video also gets link cards: the oEmbed discovery link,
 * Open Graph video tags and a Twitter player card, all pointing at the embed.
 */
export function watchHead(
  load: PlaybackLoad | undefined,
  source?: LinkCardSource,
): { meta: Meta[]; links: HeadLink[] } {
  if (!load) return { meta: [{ title: "Vidcastx" }], links: [] };
  if (!load.ok) {
    return {
      meta: [{ title: `${FAILURE_COPY[load.failure].title} · Vidcastx` }, { name: "robots", content: "noindex" }],
      links: [],
    };
  }

  const { title, description, posterUrl } = load.playback;
  const summary = shorten(description ?? `Watch ${title} on Vidcastx`);
  // A signed video is only reachable with its token, so a link without one is for a public video.
  const card = source && !source.token ? linkCard(load.playback, source.appUrl) : undefined;
  return {
    meta: [
      { title: `${title} · Vidcastx` },
      { name: "description", content: summary },
      { property: "og:type", content: "video.other" },
      { property: "og:title", content: title },
      { property: "og:description", content: summary },
      ...(posterUrl
        ? [
            { property: "og:image", content: posterUrl },
            { name: "twitter:image", content: posterUrl },
          ]
        : []),
      ...(card?.meta ?? [{ name: "twitter:card", content: posterUrl ? "summary_large_image" : "summary" }]),
      { name: "twitter:title", content: title },
    ],
    links: card?.links ?? [],
  };
}
