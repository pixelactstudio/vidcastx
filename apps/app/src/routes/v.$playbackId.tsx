import { createFileRoute, notFound } from "@tanstack/react-router";

import { env } from "#app/env";
import {
  appPlayerOptions,
  EmbedSearchSchema,
  loadPlaybackPage,
  playerOptionsFromSearch,
  siteName,
  watchHead,
  WatchPage,
} from "#app/features/watch";
import { themeColorMeta } from "#app/lib/viewer-theme";

export const Route = createFileRoute("/v/$playbackId")({
  // `token` unlocks a signed video; the rest are player options (see the embed docs).
  validateSearch: EmbedSearchSchema,
  loaderDeps: ({ search }) => ({ token: search.token }),
  loader: async ({ params, deps }) => {
    const page = await loadPlaybackPage(params.playbackId, deps.token);
    // The organization turned the watch page off: as far as a viewer can tell, there is none.
    if (page.settings?.watchPage === false) throw notFound();
    return page;
  },
  head: ({ loaderData }) => {
    const head = watchHead(
      loaderData?.load,
      { appUrl: env.VITE_APP_URL, token: loaderData?.token },
      siteName(loaderData?.settings?.branding, env.VITE_PRODUCT_NAME),
    );
    return { ...head, meta: [...head.meta, themeColorMeta(loaderData?.settings?.branding.accentColor)] };
  },
  component: WatchRoute,
});

function WatchRoute() {
  const page = Route.useLoaderData();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const options = playerOptionsFromSearch(search);
  return (
    <WatchPage
      page={page}
      startAt={options.startTime}
      options={appPlayerOptions(options)}
      onUnlock={(token) => {
        void navigate({ search: (previous) => ({ ...previous, token }), replace: true });
      }}
    />
  );
}
