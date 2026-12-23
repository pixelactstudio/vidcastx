import { Link } from "@tanstack/react-router";

import { Checkbox } from "@vidcastx/ui/components/checkbox";
import { cn } from "@vidcastx/ui/lib/utils";

import type { LibraryVideo } from "#app/features/library/types";
import type { Selection } from "#app/lib/use-selection";
import { ListRow } from "#app/components/list-row";
import { LocalDate } from "#app/components/local-date";
import { Thumbnail } from "#app/components/thumbnail";
import { VideoActionsMenu } from "#app/features/library/components/video-actions-menu";
import { VideoStatusBadge } from "#app/features/library/components/video-status-badge";
import { formatViews } from "#app/lib/format";
import { useLongPress } from "#app/lib/use-long-press";

type PhoneVideo = Pick<
  LibraryVideo,
  "id" | "title" | "folderId" | "pinned" | "status" | "thumbnailUrl" | "duration" | "views" | "visibility" | "createdAt"
> & { canEdit?: boolean; progress?: number | null };

/**
 * A video as a row on a phone. A held press selects it; while anything is selected, a tap selects too.
 * The checkbox is there for a keyboard or a screen reader before that, out of sight.
 */
export function PhoneVideoRow({ video, selection }: { video: PhoneVideo; selection?: Selection }) {
  const selectable = selection !== undefined && video.canEdit !== false;
  const selecting = selectable && selection.count > 0;
  const selected = selectable && selection.isSelected(video.id);
  const toggle = () => {
    selection?.toggle(video.id);
  };
  const press = useLongPress(selectable ? toggle : undefined);
  return (
    <ListRow
      edges="none"
      className={cn("relative items-start py-2.75 select-none", selected && "bg-selected/70 -mx-2 rounded-md px-2")}
      lead={
        <span className="relative flex">
          <Thumbnail large url={video.thumbnailUrl} duration={video.duration} />
          {selectable ? (
            // The box itself is `relative`, which would win over `sr-only` and take room in the row.
            <span className={selecting ? "absolute top-1 left-1 z-10 flex" : "sr-only"}>
              <Checkbox
                aria-label={`Select ${video.title}`}
                checked={selected}
                onCheckedChange={toggle}
                className="bg-background"
              />
            </span>
          ) : null}
        </span>
      }
      title={
        <Link
          to="/videos/$videoId"
          params={{ videoId: video.id }}
          {...press}
          onClick={(event) => {
            press.onClick(event);
            if (event.defaultPrevented || !selecting) return;
            event.preventDefault();
            toggle();
          }}
          className="line-clamp-2 whitespace-normal outline-none [-webkit-touch-callout:none] after:absolute after:inset-0"
        >
          {video.title}
        </Link>
      }
      description={
        <span className="flex flex-col items-start gap-0.5">
          {video.status === "ready" ? null : <VideoStatusBadge video={video} />}
          <span className="tabular-nums">
            {video.visibility === "private" ? "Private" : formatViews(video.views)} ·{" "}
            <LocalDate value={video.createdAt} timeToday />
          </span>
        </span>
      }
      end={
        <span className="relative z-10">
          <VideoActionsMenu video={video} />
        </span>
      }
    />
  );
}
