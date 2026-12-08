import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Clock, Film } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";

import type { SearchHit } from "#app/features/search/utils/search-results";
import { useActiveOrg } from "#app/features/organizations";
import { resultTarget, resultTimestamp } from "#app/features/search/utils/search-results";
import { videoQueryOptions } from "#app/features/videos";

function Poster({ videoId }: { videoId: string }) {
  const { id: orgId } = useActiveOrg();
  // The search API answers with ids and text only; the poster comes from the (cached) video itself.
  const poster = useQuery({ ...videoQueryOptions(orgId, videoId), select: (video) => video.thumbnailUrl });

  return (
    <div className="bg-muted relative aspect-video w-40 shrink-0 overflow-hidden">
      {poster.data ? (
        <img src={poster.data} alt="" loading="lazy" className="size-full object-cover" />
      ) : (
        <div className="text-muted-foreground flex size-full items-center justify-center">
          <Film className="size-5" />
        </div>
      )}
    </div>
  );
}

/** One search hit: poster, title, the moment it matched and the matching text. */
export function SearchResultCard({ hit }: { hit: SearchHit }) {
  const { videoId, t } = resultTarget(hit);
  const timestamp = resultTimestamp(hit);

  return (
    <Link
      to="/videos/$videoId"
      params={{ videoId }}
      search={{ t }}
      className="hover:bg-muted/60 focus-visible:ring-ring flex gap-3 p-2 outline-none focus-visible:ring-2"
    >
      <Poster videoId={videoId} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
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
        {hit.snippet ? <p className="text-muted-foreground line-clamp-3 text-xs">{hit.snippet}</p> : null}
      </div>
    </Link>
  );
}
