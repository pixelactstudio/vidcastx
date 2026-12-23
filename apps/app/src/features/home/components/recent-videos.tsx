import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { AlertCircle, ArrowRight } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { cn } from "@vidcastx/ui/lib/utils";

import { ListRow } from "#app/components/list-row";
import { LocalDate } from "#app/components/local-date";
import { Section } from "#app/components/section";
import { Thumbnail } from "#app/components/thumbnail";
import { VideoActionsMenu } from "#app/features/library";
import { useActiveOrg } from "#app/features/organizations";
import { VideoCard, videoListQueryOptions } from "#app/features/videos";
import { formatViews } from "#app/lib/format";

interface RecentVideosProps {
  title: string;
  /** How many of the newest playable videos to show. */
  shown: number;
  /** How many videos there are in all, for the link to them; `undefined` until known. */
  total?: number;
  columns: 3 | 4;
}

const GRID = {
  3: "grid gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3",
  4: "grid gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4",
} as const;

/** The newest videos that play, across every folder: cards, or rows on a phone. */
export function RecentVideos({ title, shown, total, columns }: RecentVideosProps) {
  const { id: orgId } = useActiveOrg();
  const recent = useQuery(videoListQueryOptions(orgId, { page: 1, limit: shown, status: "ready" }));
  const videos = recent.data?.videos ?? [];

  return (
    <Section
      title={title}
      actions={
        <Link
          to="/videos"
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring inline-flex items-center gap-1.5 rounded-xs text-sm font-semibold outline-none focus-visible:ring-2"
        >
          {total === undefined ? "All videos" : `All ${total.toLocaleString("en-US")} videos`}
          <ArrowRight className="size-5" aria-hidden />
        </Link>
      }
    >
      {recent.isPending ? (
        <div role="status" aria-label={`Loading ${title}`} className={GRID[columns]}>
          {Array.from({ length: shown }, (_, index) => (
            <div key={index} className="flex flex-col gap-3">
              <Skeleton className="aspect-video w-full rounded-md" />
              <Skeleton className="h-3 w-2/3" />
              <Skeleton className="h-3 w-1/3" />
            </div>
          ))}
        </div>
      ) : null}
      {recent.isError && !recent.data ? (
        <div
          role="alert"
          className="border-border flex flex-col items-center gap-3 rounded-xl border px-6 py-10 text-center"
        >
          <AlertCircle className="text-destructive size-5" aria-hidden />
          <div className="flex flex-col gap-1">
            <p className="text-sm font-semibold">Recent videos could not be loaded</p>
            <p className="text-muted-foreground text-sm">The rest of the page is up to date.</p>
          </div>
          <Button
            variant="outline"
            onClick={() => {
              void recent.refetch();
            }}
          >
            Try again
          </Button>
        </div>
      ) : null}
      {videos.length > 0 ? (
        <>
          <ul aria-label={title} className={cn(GRID[columns], "max-md:hidden")}>
            {videos.map((video) => (
              <li key={video.id} className="min-w-0">
                <VideoCard video={video} actions={<VideoActionsMenu video={video} />} />
              </li>
            ))}
          </ul>
          <ul className="md:hidden">
            {videos.map((video) => (
              <ListRow
                key={video.id}
                className="relative"
                lead={<Thumbnail large url={video.thumbnailUrl} duration={video.duration} />}
                title={
                  <Link
                    to="/videos/$videoId"
                    params={{ videoId: video.id }}
                    className="line-clamp-2 whitespace-normal outline-none after:absolute after:inset-0"
                  >
                    {video.title}
                  </Link>
                }
                description={
                  <span className="tabular-nums">
                    {video.visibility === "private" ? "Private" : formatViews(video.views)} ·{" "}
                    <LocalDate value={video.createdAt} />
                  </span>
                }
                end={
                  <span className="relative z-10">
                    <VideoActionsMenu video={video} />
                  </span>
                }
              />
            ))}
          </ul>
        </>
      ) : null}
    </Section>
  );
}
