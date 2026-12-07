import { createFileRoute } from "@tanstack/react-router";

import { VideoPage } from "#app/features/videos";

export const Route = createFileRoute("/_authenticated/_app/videos/$videoId")({
  head: () => ({ meta: [{ title: "Video · VidcastX" }] }),
  component: VideoRoute,
});

function VideoRoute() {
  const { videoId } = Route.useParams();
  return <VideoPage videoId={videoId} />;
}
