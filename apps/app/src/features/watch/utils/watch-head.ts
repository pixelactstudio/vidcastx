import type { PlaybackLoad } from "#app/features/watch/api/playback.functions";
import { FAILURE_COPY } from "#app/features/watch/utils/playback-load";

type Meta = Record<string, string>;

const DESCRIPTION_MAX = 200;

function shorten(text: string): string {
  return text.length > DESCRIPTION_MAX ? `${text.slice(0, DESCRIPTION_MAX - 1)}…` : text;
}

/**
 * Document title and social preview tags for a public page. The poster is
 * the `og:image`. Unplayable videos are kept out of search engines.
 */
export function watchHead(load: PlaybackLoad | undefined): { meta: Meta[] } {
  if (!load) return { meta: [{ title: "VidcastX" }] };
  if (!load.ok) {
    return {
      meta: [{ title: `${FAILURE_COPY[load.failure].title} · VidcastX` }, { name: "robots", content: "noindex" }],
    };
  }

  const { title, description, posterUrl } = load.playback;
  const summary = shorten(description ?? `Watch ${title} on VidcastX`);
  return {
    meta: [
      { title: `${title} · VidcastX` },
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
      { name: "twitter:card", content: posterUrl ? "summary_large_image" : "summary" },
      { name: "twitter:title", content: title },
    ],
  };
}
