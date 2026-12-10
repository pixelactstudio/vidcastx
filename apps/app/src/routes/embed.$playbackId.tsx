import { createFileRoute } from "@tanstack/react-router";

import {
  appPlayerOptions,
  EmbedPage,
  EmbedSearchSchema,
  loadPlaybackPage,
  playerOptionsFromSearch,
  watchHead,
} from "#app/features/watch";

export const Route = createFileRoute("/embed/$playbackId")({
  // `token` unlocks a signed video; the rest are player options (see the embed docs).
  validateSearch: EmbedSearchSchema,
  loaderDeps: ({ search }) => ({ token: search.token }),
  loader: ({ params, deps }) => loadPlaybackPage(params.playbackId, deps.token),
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
  const search = Route.useSearch();
  const options = playerOptionsFromSearch(search);
  return <EmbedPage load={load} token={search.token} startAt={options.startTime} options={appPlayerOptions(options)} />;
}
