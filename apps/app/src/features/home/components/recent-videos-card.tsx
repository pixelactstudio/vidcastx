import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Upload } from "lucide-react";

import { Button, buttonVariants } from "@vidcastx/ui/components/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import { ErrorState } from "#app/components/error-state";
import { LocalDate } from "#app/components/local-date";
import { useActiveOrg } from "#app/features/organizations";
import { useCreateActions } from "#app/features/shell";
import { videoListQueryOptions, VideoStatusBadge, VideoThumbnail } from "#app/features/videos";
import { formatDuration } from "#app/lib/format";

const RECENT_LIMIT = 6;

/** The newest videos across every folder, with their status. */
export function RecentVideosCard() {
  const { id: orgId } = useActiveOrg();
  const actions = useCreateActions();
  const recent = useQuery(videoListQueryOptions(orgId, { page: 1, limit: RECENT_LIMIT }));
  const videos = recent.data?.videos ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Recent videos</CardTitle>
        <CardDescription>The latest uploads, across every folder.</CardDescription>
        <CardAction>
          <Link to="/videos" className={buttonVariants({ variant: "ghost", size: "sm" })}>
            View all
            <ArrowRight />
          </Link>
        </CardAction>
      </CardHeader>
      <CardContent className="px-0">
        {recent.isPending ? (
          <div className="flex flex-col gap-3 px-4">
            {Array.from({ length: 3 }, (_, index) => (
              <div key={index} className="flex items-center gap-3">
                <Skeleton className="aspect-video w-24" />
                <div className="flex flex-1 flex-col gap-1.5">
                  <Skeleton className="h-3 w-1/2" />
                  <Skeleton className="h-3 w-1/4" />
                </div>
              </div>
            ))}
          </div>
        ) : null}
        {recent.isError ? (
          <div className="px-4">
            <ErrorState
              title="Could not load recent videos"
              error={recent.error}
              onRetry={() => {
                void recent.refetch();
              }}
            />
          </div>
        ) : null}
        {recent.data && videos.length === 0 ? (
          <div className="mx-4 flex flex-col items-center gap-3 border border-dashed px-6 py-10 text-center rounded-lg">
            <p className="text-sm font-medium">No videos yet</p>
            <p className="text-muted-foreground max-w-xs text-sm">
              Upload a file or import one from a link. It is transcoded for streaming on any device.
            </p>
            <Button
              size="sm"
              onClick={() => {
                actions.upload("file");
              }}
            >
              <Upload />
              Upload a video
            </Button>
          </div>
        ) : null}
        {videos.length > 0 ? (
          <ul aria-label="Recent videos" className="divide-y border-y">
            {videos.map((video) => (
              <li key={video.id}>
                <Link
                  to="/videos/$videoId"
                  params={{ videoId: video.id }}
                  className="hover:bg-secondary flex items-center gap-3 px-4 py-2.5 transition-colors rounded-md"
                >
                  <VideoThumbnail url={video.thumbnailUrl} className="w-24" />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-sm font-medium">{video.title}</span>
                    <span className="text-muted-foreground text-xs">
                      <LocalDate value={video.createdAt} />
                      {video.duration === null ? null : ` · ${formatDuration(video.duration)}`}
                    </span>
                  </span>
                  <VideoStatusBadge status={video.status} />
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}
