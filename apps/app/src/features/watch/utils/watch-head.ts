import type { PlaybackInfo, PlaybackLoad } from "#app/features/watch/api/playback.functions";
import { embedSize } from "#app/features/watch/utils/embed-size";
import { FAILURE_COPY } from "#app/features/watch/utils/playback-load";
import { buildShareLinks } from "#app/lib/share-links";

type Meta = Record<string, string>;
type HeadLink = Record<string, string>;
/** A `<script>` in the head: here only the VideoObject JSON-LD. */
interface HeadScript {
  type: string;
  children: string;
}

export interface WatchHead {
  meta: Meta[];
  links: HeadLink[];
  scripts: HeadScript[];
}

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

/** Seconds as an ISO 8601 duration (`PT1H2M3S`), which schema.org wants. */
export function isoDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const parts = [
    hours > 0 ? `${String(hours)}H` : "",
    minutes > 0 ? `${String(minutes)}M` : "",
    secs > 0 || total === 0 ? `${String(secs)}S` : "",
  ];
  return `PT${parts.join("")}`;
}

/** JSON for a `<script>` element: `<` escaped so a title cannot close the script. */
function scriptJson(value: unknown): string {
  return JSON.stringify(value).replaceAll("<", String.raw`\u003c`);
}

/** The schema.org VideoObject search engines read for video results. */
function videoObject(playback: PlaybackInfo, watchUrl: string, embedUrl: string, summary: string): HeadScript {
  const data: Record<string, string> = {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: playback.title,
    description: summary,
    uploadDate: new Date(playback.createdAt).toISOString(),
    embedUrl,
    url: watchUrl,
  };
  if (playback.posterUrl) data.thumbnailUrl = playback.posterUrl;
  if (playback.duration !== null && playback.duration > 0) data.duration = isoDuration(playback.duration);
  return { type: "application/ld+json", children: scriptJson(data) };
}

/**
 * Document title and social preview tags for a public page. The poster is
 * the `og:image`. Unplayable videos are kept out of search engines. With
 * `source`, a public video also gets link cards: the oEmbed discovery link,
 * Open Graph video tags and a Twitter player card, all pointing at the embed, plus the canonical
 * link, `og:url` and VideoObject JSON-LD for search engines. A link with a token (a private video)
 * is never indexed. `site` is who sent the video out: the organization's brand name, else the
 * product's. It ends every title, the card's too (iMessage and WhatsApp show no `og:site_name`).
 */
export function watchHead(load: PlaybackLoad | undefined, source?: LinkCardSource, site = "Vidcastx"): WatchHead {
  if (!load) return { meta: [{ title: site }], links: [], scripts: [] };
  if (!load.ok) {
    const { title, description } = FAILURE_COPY[load.failure];
    const heading = `${title} · ${site}`;
    return {
      meta: [
        { title: heading },
        { name: "description", content: description },
        { property: "og:site_name", content: site },
        { property: "og:title", content: heading },
        { property: "og:description", content: description },
        { name: "robots", content: "noindex" },
      ],
      links: [],
      scripts: [],
    };
  }

  const { title, description, posterUrl } = load.playback;
  const summary = shorten(description ?? `Watch ${title} on ${site}`);
  const heading = `${title} · ${site}`;
  // A signed video is only reachable with its token, so a link without one is for a public video.
  const card = source && !source.token ? linkCard(load.playback, source.appUrl) : undefined;
  const urls = source && !source.token ? buildShareLinks(source.appUrl, load.playback.playbackId) : undefined;
  return {
    meta: [
      { title: heading },
      { name: "description", content: summary },
      { property: "og:site_name", content: site },
      { property: "og:type", content: "video.other" },
      { property: "og:title", content: heading },
      { property: "og:description", content: summary },
      ...(posterUrl
        ? [
            { property: "og:image", content: posterUrl },
            { name: "twitter:image", content: posterUrl },
          ]
        : []),
      ...(card?.meta ?? [{ name: "twitter:card", content: posterUrl ? "summary_large_image" : "summary" }]),
      { name: "twitter:title", content: heading },
      ...(urls ? [{ property: "og:url", content: urls.watchUrl }] : []),
      ...(source?.token ? [{ name: "robots", content: "noindex" }] : []),
    ],
    links: [...(urls ? [{ rel: "canonical", href: urls.watchUrl }] : []), ...(card?.links ?? [])],
    scripts: urls ? [videoObject(load.playback, urls.watchUrl, urls.embedUrl, summary)] : [],
  };
}
