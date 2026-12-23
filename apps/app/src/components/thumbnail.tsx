import { Film01 } from "@untitledui/icons";

import { cn } from "@vidcastx/ui/lib/utils";

import { formatDuration } from "#app/lib/format";

/** A small poster beside a video's name: 72x40 in tables and menus, 128x72 (`large`) in lists. */
export function Thumbnail({
  url,
  duration,
  large = false,
  className,
}: {
  url: string | null | undefined;
  /** Shown as a chip on a large thumbnail. */
  duration?: number | null;
  large?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "bg-muted text-icon relative flex aspect-video shrink-0 items-center justify-center overflow-hidden",
        large ? "w-32 rounded-md" : "w-18 rounded-sm",
        className,
      )}
    >
      {url ? <img src={url} alt="" loading="lazy" className="size-full object-cover" /> : <Film01 className="size-4" />}
      {large && duration !== null && duration !== undefined ? (
        <span className="bg-media-chip text-media-fg absolute right-1 bottom-1 rounded-xs px-1.5 py-0.5 text-xs font-medium tabular-nums">
          {formatDuration(duration)}
        </span>
      ) : null}
    </span>
  );
}
