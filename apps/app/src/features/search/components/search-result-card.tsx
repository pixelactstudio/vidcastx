import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Clock, Film } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";

import type { SearchHit } from "#app/features/search/utils/search-results";
import { LocalDate } from "#app/components/local-date";
import { useActiveOrg } from "#app/features/organizations";
import { resultTarget, resultTimestamp } from "#app/features/search/utils/search-results";
import { videoQueryOptions } from "#app/features/videos";
import { formatDuration } from "#app/lib/format";

/** The search API answers with ids and text only; poster, length and date come from the (cached) video itself. */
function useHitVideo(videoId: string) {
  const { id: orgId } = useActiveOrg();
  return useQuery({
    ...videoQueryOptions(orgId, videoId),
    select: (video) => ({ thumbnailUrl: video.thumbnailUrl, duration: video.duration, createdAt: video.createdAt }),
  }).data;
}

function Poster({ url, duration }: { url: string | null | undefined; duration: number | null | undefined }) {
  return (
    <div className="bg-muted relative aspect-video w-40 shrink-0 overflow-hidden rounded-md">
      {url ? (
        <img src={url} alt="" loading="lazy" className="size-full object-cover" />
      ) : (
        <div className="text-muted-foreground flex size-full items-center justify-center">
          <Film className="size-5" />
        </div>
      )}
      {duration ? (
        <span className="absolute right-1 bottom-1 bg-black/75 px-1 py-px font-mono text-xs text-white tabular-nums">
          {formatDuration(duration)}
        </span>
      ) : null}
    </div>
  );
}

/** One search hit: poster, title, the moment it matched and the matching text. */
export function SearchResultCard({ hit }: { hit: SearchHit }) {
  const { videoId, t } = resultTarget(hit);
  const timestamp = resultTimestamp(hit);
  const video = useHitVideo(videoId);

  return (
    <Link
      to="/videos/$videoId"
      params={{ videoId }}
      search={{ t }}
      className="hover:bg-secondary focus-visible:ring-ring flex gap-4 p-2 outline-none focus-visible:ring-2 rounded-md"
    >
      <Poster url={video?.thumbnailUrl} duration={video?.duration} />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 py-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <p className="truncate text-sm font-medium">{hit.title}</p>
          {timestamp ? (
            <Badge variant="secondary" className="tabular-nums">
              <Clock />
              {timestamp}
            </Badge>
          ) : (
            <Badge variant="outline">Title</Badge>
          )}
        </div>
        {video ? (
          <p className="text-muted-foreground text-sm">
            Uploaded <LocalDate value={video.createdAt} />
          </p>
        ) : null}
        {hit.snippet ? <p className="text-muted-foreground line-clamp-2 text-sm">{hit.snippet}</p> : null}
      </div>
    </Link>
  );
}
