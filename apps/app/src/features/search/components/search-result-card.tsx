import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Film01, Play } from "@untitledui/icons";

import { Badge } from "@vidcastx/ui/components/badge";

import type { SearchHit, VideoResult } from "#app/features/search/utils/search-results";
import { LocalDate } from "#app/components/local-date";
import { useActiveOrg } from "#app/features/organizations";
import { highlightParts, resultTarget, resultTimestamp } from "#app/features/search/utils/search-results";
import { videoQueryOptions } from "#app/features/videos";
import { formatDuration } from "#app/lib/format";

/** At or above this, a match by meaning is worth pointing out in the brand color. */
const STRONG_MATCH = 90;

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
    <div className="bg-media-placeholder relative aspect-video w-full shrink-0 overflow-hidden rounded-md sm:w-56">
      {url ? (
        <img src={url} alt="" loading="lazy" className="size-full object-cover" />
      ) : (
        <div className="text-muted-foreground flex size-full items-center justify-center">
          <Film01 className="size-5" />
        </div>
      )}
      {duration ? (
        <span className="bg-media-chip text-media-fg absolute right-2 bottom-2 rounded-sm px-1.5 py-0.5 font-mono text-xs tabular-nums">
          {formatDuration(duration)}
        </span>
      ) : null}
    </div>
  );
}

/** A text with the words of the query in bold. */
export function Highlighted({ text, query }: { text: string; query: string }) {
  return highlightParts(text, query).map((part) =>
    part.matched ? (
      <strong key={part.at} className="text-foreground font-semibold">
        {part.text}
      </strong>
    ) : (
      <span key={part.at}>{part.text}</span>
    ),
  );
}

function Moment({ hit, query }: { hit: SearchHit; query: string }) {
  const { videoId, t } = resultTarget(hit);
  return (
    <li>
      <Link
        to="/videos/$videoId"
        params={{ videoId }}
        search={{ t }}
        className="bg-secondary hover:bg-accent focus-visible:ring-ring/40 flex items-start gap-3 rounded-md p-2.5 text-sm outline-none focus-visible:ring-4"
      >
        <span className="bg-background flex shrink-0 items-center gap-1 rounded-sm border px-1.5 py-0.5 font-mono text-xs tabular-nums">
          <Play aria-hidden className="text-brand size-3" />
          {resultTimestamp(hit)}
        </span>
        <span className="text-muted-foreground line-clamp-2 min-w-0">
          {hit.snippet === null ? (
            <>
              Chapter: <Highlighted text={hit.chapter ?? ""} query={query} />
            </>
          ) : (
            <>
              “<Highlighted text={hit.snippet} query={query} />”
            </>
          )}
        </span>
      </Link>
    </li>
  );
}

/** One video that matched: its poster and title, how well it matched, and the moments to jump to. */
export function SearchResultCard({ result, query }: { result: VideoResult; query: string }) {
  const video = useHitVideo(result.videoId);
  return (
    <article className="bg-card flex flex-col gap-4 rounded-xl border p-4 shadow-xs sm:flex-row">
      <Poster url={video?.thumbnailUrl} duration={video?.duration} />
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <Link
              to="/videos/$videoId"
              params={{ videoId: result.videoId }}
              className="focus-visible:ring-ring/40 truncate rounded-xs text-base font-semibold outline-none hover:underline focus-visible:ring-4"
            >
              {result.title}
            </Link>
            {video ? (
              <p className="text-muted-foreground text-sm">
                {video.duration === null ? null : `${formatDuration(video.duration)} · `}
                <LocalDate value={video.createdAt} />
              </p>
            ) : null}
          </div>
          {result.match === null ? (
            <Badge variant="outline">{result.moments.length > 0 ? "Words" : "Title"}</Badge>
          ) : (
            <Badge
              variant={result.match >= STRONG_MATCH ? "default" : "secondary"}
              className="gap-1.5 before:size-1.5 before:rounded-full before:bg-current"
            >
              {result.match}% match
            </Badge>
          )}
        </div>
        {result.moments.length > 0 ? (
          <ul aria-label={`Moments in ${result.title}`} className="flex flex-col gap-2">
            {result.moments.map((hit) => (
              <Moment key={`${String(hit.startSeconds)}:${hit.chapter ?? ""}`} hit={hit} query={query} />
            ))}
          </ul>
        ) : null}
      </div>
    </article>
  );
}
