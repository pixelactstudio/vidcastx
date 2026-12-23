import type { UseQueryResult } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Upload01 } from "@untitledui/icons";

import { Button, buttonVariants } from "@vidcastx/ui/components/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { VideoCardData } from "#app/features/videos";
import { ErrorState } from "#app/components/error-state";
import { useCanEdit } from "#app/features/organizations";
import { useCreateActions } from "#app/features/shell";
import { VideoCard } from "#app/features/videos";

const SHOWN = 6;
const GRID = "grid gap-x-4 gap-y-6 sm:grid-cols-2 xl:grid-cols-3";

/** The newest videos across every folder. */
export function RecentVideosCard({
  recent,
}: {
  recent: Pick<UseQueryResult<{ videos: VideoCardData[] }>, "data" | "error" | "isPending" | "refetch">;
}) {
  const actions = useCreateActions();
  const canEdit = useCanEdit();
  const videos = recent.data?.videos.slice(0, SHOWN) ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Recent videos</CardTitle>
        <CardAction>
          <Link to="/library" className={buttonVariants({ variant: "ghost", size: "sm", className: "-my-1 -mr-2" })}>
            View library
            <ArrowRight />
          </Link>
        </CardAction>
      </CardHeader>
      <CardContent>
        {recent.isPending ? (
          <div className={GRID}>
            {Array.from({ length: SHOWN }, (_, index) => (
              <div key={index} className="flex flex-col gap-3">
                <Skeleton className="aspect-video w-full rounded-lg" />
                <Skeleton className="h-3 w-2/3" />
              </div>
            ))}
          </div>
        ) : null}
        {recent.error ? (
          <ErrorState
            title="Could not load recent videos"
            error={recent.error}
            onRetry={() => {
              void recent.refetch();
            }}
          />
        ) : null}
        {recent.data && videos.length === 0 ? (
          <div className="flex flex-col items-center gap-3 px-6 py-10 text-center">
            <p className="text-sm font-semibold">No videos yet</p>
            <p className="text-muted-foreground max-w-xs text-sm">
              Upload a file or import one from a link. It is transcoded for streaming on any device.
            </p>
            {canEdit ? (
              <Button
                onClick={() => {
                  actions.upload("file");
                }}
              >
                <Upload01 />
                Upload a video
              </Button>
            ) : null}
          </div>
        ) : null}
        {videos.length > 0 ? (
          <ul aria-label="Recent videos" className={GRID}>
            {videos.map((video) => (
              <li key={video.id} className="min-w-0">
                <VideoCard video={video} />
              </li>
            ))}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}
