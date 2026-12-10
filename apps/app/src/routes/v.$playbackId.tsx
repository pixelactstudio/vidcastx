import { createFileRoute } from "@tanstack/react-router";

import { env } from "#app/env";
import {
  appPlayerOptions,
  EmbedSearchSchema,
  loadPlaybackPage,
  playerOptionsFromSearch,
  watchHead,
  WatchPage,
} from "#app/features/watch";

export const Route = createFileRoute("/v/$playbackId")({
  // `token` unlocks a signed video; the rest are player options (see the embed docs).
  validateSearch: EmbedSearchSchema,
  loaderDeps: ({ search }) => ({ token: search.token }),
  loader: ({ params, deps }) => loadPlaybackPage(params.playbackId, deps.token),
  head: ({ loaderData, match }) => watchHead(loaderData, { appUrl: env.VITE_APP_URL, token: match.search.token }),
  component: WatchRoute,
});

function WatchRoute() {
  const load = Route.useLoaderData();
  const search = Route.useSearch();
  const options = playerOptionsFromSearch(search);
  return <WatchPage load={load} token={search.token} startAt={options.startTime} options={appPlayerOptions(options)} />;
}
