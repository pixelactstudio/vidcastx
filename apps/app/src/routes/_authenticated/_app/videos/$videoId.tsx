import { useCallback } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import type { VideoTab } from "#app/features/videos";
import { MoveVideoDialog } from "#app/features/library";
import { PlaylistsSubmenu } from "#app/features/playlists";
import { VIDEO_TABS, VideoPage } from "#app/features/videos";
import { pageHead } from "#app/lib/page-title";
import { parseStartTime } from "#app/lib/start-time";

export const Route = createFileRoute("/_authenticated/_app/videos/$videoId")({
  validateSearch: z.object({
    // `?t=` is where search results and shared links start the video; a mangled value starts it from the top.
    t: z
      .unknown()
      .transform((raw) => parseStartTime(raw))
      .optional(),
    tab: z.enum(VIDEO_TABS).optional().catch(undefined),
  }),
  head: () => pageHead("Video"),
  component: VideoRoute,
});

function VideoRoute() {
  const { videoId } = Route.useParams();
  const { t, tab } = Route.useSearch();
  const { session } = Route.useRouteContext();
  const navigate = Route.useNavigate();
  const showTab = useCallback(
    (next: VideoTab) => {
      void navigate({ search: (search) => ({ ...search, tab: next === "details" ? undefined : next }) });
    },
    [navigate],
  );
  return (
    <VideoPage
      videoId={videoId}
      startAt={t}
      tab={tab ?? "details"}
      onTabChange={showTab}
      userName={session.user.name}
      moveDialog={(video, open, onOpenChange) => (
        <MoveVideoDialog
          open={open}
          onOpenChange={onOpenChange}
          videoId={video.id}
          title={video.title}
          currentFolderId={video.folderId}
        />
      )}
      playlists={(video) => <PlaylistsSubmenu videoId={video.id} />}
    />
  );
}
