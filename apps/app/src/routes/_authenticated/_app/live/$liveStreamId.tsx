import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { LiveStreamPage, STREAM_TABS } from "#app/features/live-streams";
import { pageHead } from "#app/lib/page-title";

export const Route = createFileRoute("/_authenticated/_app/live/$liveStreamId")({
  // The broadcast page sends people to a tab; anything else is ignored.
  validateSearch: z.object({ tab: z.enum(STREAM_TABS).optional().catch(undefined) }),
  head: () => pageHead("Live stream"),
  component: LiveStreamRoute,
});

function LiveStreamRoute() {
  const { liveStreamId } = Route.useParams();
  const { tab } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <LiveStreamPage
      key={liveStreamId}
      liveStreamId={liveStreamId}
      tab={tab}
      onTabChange={(next) => {
        void navigate({ search: { tab: next }, replace: true });
      }}
    />
  );
}
