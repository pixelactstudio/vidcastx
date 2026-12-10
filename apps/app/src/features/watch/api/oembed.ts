import { loadPlayback } from "#app/features/watch/api/playback.functions";
import { embedSize } from "#app/features/watch/utils/embed-size";
import { buildShareLinks } from "#app/lib/share-links";

const PROVIDER_NAME = "Vidcastx";
// Only the watch and embed pages of a playback ID are links this endpoint answers for.
const LINK_PATH = /^\/(?:v|embed)\/(pb_[A-Za-z0-9]+)\/?$/;

interface OembedOptions {
  /** The app's public URL (`VITE_APP_URL`). */
  appUrl: string;
}

function json(body: Record<string, unknown>, status: number, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers });
}

function notFound(): Response {
  return json({ error: "Not found" }, 404);
}

/** The playback ID in a watch or embed link on this app, or undefined for any other link. */
function playbackIdOf(link: string | null, appUrl: string): string | undefined {
  if (!link || !URL.canParse(link)) return undefined;
  const url = new URL(link);
  if (url.origin !== new URL(appUrl).origin) return undefined;
  return LINK_PATH.exec(url.pathname)?.[1];
}

/** A positive whole-number `maxwidth` or `maxheight`; anything else means no limit. */
function limitOf(raw: string | null): number | undefined {
  const value = Number(raw);
  return raw && Number.isFinite(value) && value > 0 ? value : undefined;
}

function iframe(src: string, width: number, height: number): string {
  return `<iframe src="${src}" width="${width}" height="${height}" frameborder="0" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe>`;
}

/**
 * `GET /oembed?url=…&maxwidth=…&maxheight=…&format=json`: the oEmbed
 * description of a public video's watch link. The lookup carries no token,
 * so a private (signed) video answers like an unknown link: 404.
 */
export async function handleOembed(request: Request, { appUrl }: OembedOptions): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const format = query.get("format");
  if (format && format !== "json") return json({ error: "Only the json format is supported" }, 501);

  const playbackId = playbackIdOf(query.get("url"), appUrl);
  if (!playbackId) return notFound();

  const load = await loadPlayback({ data: { playbackId } });
  if (!load.ok) return load.failure === "unavailable" ? json({ error: "Video lookup failed" }, 502) : notFound();

  const { playback } = load;
  const { embedUrl } = buildShareLinks(appUrl, playbackId);
  const { width, height } = embedSize(playback.aspectRatio, {
    maxWidth: limitOf(query.get("maxwidth")),
    maxHeight: limitOf(query.get("maxheight")),
  });
  return json(
    {
      version: "1.0",
      type: "video",
      provider_name: PROVIDER_NAME,
      provider_url: new URL(appUrl).origin,
      title: playback.title,
      ...(playback.posterUrl ? { thumbnail_url: playback.posterUrl } : {}),
      width,
      height,
      html: iframe(embedUrl, width, height),
    },
    200,
    { "cache-control": "public, max-age=300" },
  );
}
