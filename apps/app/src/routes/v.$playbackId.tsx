import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { env } from "#app/env";
import { loadPlayback, watchHead, WatchPage } from "#app/features/watch";
import { parseStartTime } from "#app/lib/start-time";

export const Route = createFileRoute("/v/$playbackId")({
  // Both come from the link: `token` unlocks a signed video, `t` starts it part way in.
  validateSearch: z.object({
    token: z.string().min(1).max(4096).optional().catch(undefined),
    t: z
      .unknown()
      .transform((raw) => parseStartTime(raw))
      .optional(),
  }),
  loaderDeps: ({ search }) => ({ token: search.token }),
  loader: ({ params, deps }) => loadPlayback({ data: { playbackId: params.playbackId, token: deps.token } }),
  head: ({ loaderData, match }) => watchHead(loaderData, { appUrl: env.VITE_APP_URL, token: match.search.token }),
  component: WatchRoute,
});

function WatchRoute() {
  const load = Route.useLoaderData();
  const { token, t } = Route.useSearch();
  return <WatchPage load={load} token={token} startAt={t} />;
}
