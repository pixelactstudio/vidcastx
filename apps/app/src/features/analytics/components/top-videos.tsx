import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { BarChart01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";

import type { Column } from "#app/components/data-table";
import type { OrganizationAnalytics } from "#app/features/analytics/api/analytics";
import { DataTable } from "#app/components/data-table";
import { EmptyState } from "#app/components/empty-state";
import { ListRow } from "#app/components/list-row";
import { Section } from "#app/components/section";
import { Thumbnail } from "#app/components/thumbnail";
import { formatBig, formatPlayed, formatRate, formatWatchTime } from "#app/features/analytics/utils/analytics-format";

type TopVideo = OrganizationAnalytics["topVideos"][number];

/** How many a phone lists before it is asked for the rest. */
const PHONE_ROWS = 5;

function Title({ video }: { video: TopVideo }) {
  return (
    <Link
      to="/videos/$videoId"
      params={{ videoId: video.videoId }}
      className="text-foreground focus-visible:ring-ring truncate rounded-xs font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2"
    >
      {video.title}
    </Link>
  );
}

const COLUMNS: Column<TopVideo>[] = [
  {
    key: "video",
    header: "Video",
    className: "w-full max-w-0",
    cell: (video) => (
      <span className="flex min-w-0 items-center gap-3">
        <Thumbnail url={video.thumbnailUrl} />
        <Title video={video} />
      </span>
    ),
  },
  { key: "views", header: "Views", className: "text-right", cell: (video) => formatBig(video.views) },
  { key: "watched", header: "Watch time", className: "text-right", cell: (video) => formatPlayed(video.watchSeconds) },
  { key: "completed", header: "Completed", className: "text-right", cell: (video) => formatRate(video.completionRate) },
];

/** The videos watched most in the period. */
export function TopVideos({ videos }: { videos: OrganizationAnalytics["topVideos"] }) {
  const [all, setAll] = useState(false);
  return (
    <Section title="Most viewed videos">
      {videos.length === 0 ? (
        <EmptyState
          icon={BarChart01}
          title="No video was watched in this period"
          description="Views appear a few seconds after somebody presses play."
        />
      ) : (
        <>
          <DataTable
            label="Most viewed videos"
            columns={COLUMNS}
            rows={videos}
            rowKey={(video) => video.videoId}
            phone={(video) =>
              all || videos.indexOf(video) < PHONE_ROWS ? (
                <ListRow
                  key={video.videoId}
                  lead={<Thumbnail url={video.thumbnailUrl} />}
                  title={<Title video={video} />}
                  description={`${formatBig(video.views, 10_000)} views · ${formatWatchTime(video.watchSeconds)}`}
                />
              ) : null
            }
          />
          {all || videos.length <= PHONE_ROWS ? null : (
            <Button
              variant="outline"
              className="h-11 md:hidden"
              onClick={() => {
                setAll(true);
              }}
            >
              Show all {videos.length} videos
            </Button>
          )}
        </>
      )}
    </Section>
  );
}
