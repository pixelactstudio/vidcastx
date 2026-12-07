import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { EmbedPage, loadPlayback, watchHead } from "#app/features/watch";
import { parseStartTime } from "#app/lib/start-time";

export const Route = createFileRoute("/embed/$playbackId")({
  validateSearch: z.object({
    token: z.string().min(1).max(4096).optional().catch(undefined),
    t: z
      .unknown()
      .transform((raw) => parseStartTime(raw))
      .optional(),
  }),
  loaderDeps: ({ search }) => ({ token: search.token }),
  loader: ({ params, deps }) => loadPlayback({ data: { playbackId: params.playbackId, token: deps.token } }),
  head: ({ loaderData }) => {
    const { meta } = watchHead(loaderData);
    // Embeds are for other people's pages, not for search results.
    return { meta: [...meta.filter((tag) => tag.name !== "robots"), { name: "robots", content: "noindex" }] };
  },
  // Embeds exist to be framed by any site, so say so explicitly for this route only.
  headers: () => ({ "Content-Security-Policy": "frame-ancestors *" }),
  component: EmbedRoute,
});

function EmbedRoute() {
  const load = Route.useLoaderData();
  const { token, t } = Route.useSearch();
  return <EmbedPage load={load} token={token} startAt={t} />;
}
