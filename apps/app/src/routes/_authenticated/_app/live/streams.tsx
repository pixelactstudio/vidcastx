import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { LiveStreamsPage } from "#app/features/live-streams";

export const Route = createFileRoute("/_authenticated/_app/live/streams")({
  // `create` opens the create dialog (the app's "New live stream" lands here); anything else is ignored.
  validateSearch: z.object({ create: z.boolean().optional().catch(undefined) }),
  head: () => ({ meta: [{ title: "Live streams · VidcastX" }] }),
  component: LiveStreamsRoute,
});

function LiveStreamsRoute() {
  const { create } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <LiveStreamsPage
      startCreating={create === true}
      onStartCreating={() => {
        void navigate({ search: {}, replace: true });
      }}
    />
  );
}
