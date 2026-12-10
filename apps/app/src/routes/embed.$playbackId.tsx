import { createFileRoute, notFound } from "@tanstack/react-router";

import { env } from "#app/env";
import {
  appPlayerOptions,
  EmbedPage,
  embedFramePolicy,
  EmbedSearchSchema,
  loadPlaybackPage,
  playerOptionsFromSearch,
  siteName,
  watchHead,
} from "#app/features/watch";

export const Route = createFileRoute("/embed/$playbackId")({
  // `token` unlocks a signed video; the rest are player options (see the embed docs).
  validateSearch: EmbedSearchSchema,
  loaderDeps: ({ search }) => ({ token: search.token }),
  loader: async ({ params, deps }) => {
    const page = await loadPlaybackPage(params.playbackId, deps.token);
    // The organization turned the embed off: as far as a viewer can tell, there is none.
    if (page.settings?.embed === false) throw notFound();
    return page;
  },
  head: ({ loaderData }) => {
    const { meta } = watchHead(
      loaderData?.load,
      undefined,
      siteName(loaderData?.settings?.branding, env.VITE_PRODUCT_NAME),
    );
    // Embeds are for other people's pages, not for search results.
    return { meta: [...meta.filter((tag) => tag.name !== "robots"), { name: "robots", content: "noindex" }] };
  },
  // Any site may frame the embed, unless the video or its organization lists the sites that may.
  headers: ({ loaderData }) => ({
    "Content-Security-Policy": embedFramePolicy(loaderData?.settings?.embedDomains ?? []),
  }),
  component: EmbedRoute,
});

function EmbedRoute() {
  const page = Route.useLoaderData();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const options = playerOptionsFromSearch(search);
  return (
    <EmbedPage
      page={page}
      startAt={options.startTime}
      options={appPlayerOptions(options)}
      onUnlock={(token) => {
        void navigate({ search: (previous) => ({ ...previous, token }), replace: true });
      }}
    />
  );
}
