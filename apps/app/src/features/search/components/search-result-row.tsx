import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import { Badge } from "@vidcastx/ui/components/badge";

import type { SearchHit } from "#app/features/search/utils/search-results";
import { LocalDate } from "#app/components/local-date";
import { Thumbnail } from "#app/components/thumbnail";
import { useActiveOrg } from "#app/features/organizations";
import { highlightParts, resultTarget, resultTimestamp } from "#app/features/search/utils/search-results";
import { useIsPhone } from "#app/lib/use-media-query";
import { videoQueryOptions } from "#app/features/videos";

/** The search API answers with ids and text only; poster, length and date come from the (cached) video itself. */
function useHitVideo(videoId: string) {
  const { id: orgId } = useActiveOrg();
  return useQuery({
    ...videoQueryOptions(orgId, videoId),
    select: (video) => ({ thumbnailUrl: video.thumbnailUrl, duration: video.duration, createdAt: video.createdAt }),
  }).data;
}

/** A text with the words of the query in colour. */
function Highlighted({ text, query }: { text: string; query: string }) {
  return highlightParts(text, query).map((part) =>
    part.matched ? (
      <mark key={part.at} className="text-brand-secondary bg-transparent font-medium">
        {part.text}
      </mark>
    ) : (
      <span key={part.at}>{part.text}</span>
    ),
  );
}

/** One match: the video, and what was said or which chapter at which second. The whole row opens it there. */
export function SearchResultRow({ hit, query }: { hit: SearchHit; query: string }) {
  const video = useHitVideo(hit.videoId);
  const { videoId, t } = resultTarget(hit);
  const timestamp = resultTimestamp(hit);
  // A phone puts the sentence under the picture, the full width of the row.
  const phone = useIsPhone();
  const said =
    hit.snippet === null ? (
      <>
        Chapter: <Highlighted text={hit.chapter ?? ""} query={query} />
      </>
    ) : (
      <Highlighted text={hit.snippet} query={query} />
    );
  return (
    <li>
      <Link
        to="/videos/$videoId"
        params={{ videoId }}
        search={{ t }}
        className="hover:bg-accent focus-visible:ring-ring -mx-3 flex items-start gap-4 rounded-xl p-3 outline-none focus-visible:ring-2 max-md:flex-wrap max-md:gap-x-3 max-md:gap-y-2"
      >
        <Thumbnail large url={video?.thumbnailUrl} duration={video?.duration} className="md:w-40" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 md:pt-2">
          <span className="text-foreground truncate text-sm font-medium">{hit.title}</span>
          {video && !phone ? (
            <span className="text-muted-foreground text-sm">
              <LocalDate value={video.createdAt} />
            </span>
          ) : null}
          {timestamp === null ? (
            <span className="pt-1">
              <Badge variant="secondary">Title</Badge>
            </span>
          ) : (
            <span className="flex gap-3 pt-1.5 text-sm">
              <span className="text-brand-secondary min-w-9 shrink-0 font-medium tabular-nums">{timestamp}</span>
              {phone ? null : <span className="text-secondary-foreground line-clamp-2 min-w-0">{said}</span>}
            </span>
          )}
        </span>
        {phone && timestamp !== null ? (
          <span className="text-secondary-foreground line-clamp-3 basis-full text-sm">{said}</span>
        ) : null}
      </Link>
    </li>
  );
}
