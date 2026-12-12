import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { MoveVideoButton } from "#app/features/library";
import { AddToPlaylistMenu } from "#app/features/playlists";
import { VideoPage } from "#app/features/videos";
import { parseStartTime } from "#app/lib/start-time";

export const Route = createFileRoute("/_authenticated/_app/videos/$videoId")({
  // `?t=` is where search results and shared links start the video; a mangled value starts it from the top.
  validateSearch: z.object({
    t: z
      .unknown()
      .transform((raw) => parseStartTime(raw))
      .optional(),
  }),
  head: () => ({ meta: [{ title: "Video · Vidcastx" }] }),
  component: VideoRoute,
});

function VideoRoute() {
  const { videoId } = Route.useParams();
  const { t } = Route.useSearch();
  return (
    <VideoPage
      videoId={videoId}
      startAt={t}
      moveAction={(video) => <MoveVideoButton videoId={video.id} title={video.title} folderId={video.folderId} />}
      playlistAction={(video) => <AddToPlaylistMenu videoId={video.id} />}
    />
  );
}
