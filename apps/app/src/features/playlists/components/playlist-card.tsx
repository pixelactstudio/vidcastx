import { Link } from "@tanstack/react-router";
import { Globe01, Lock01, Rows01 } from "@untitledui/icons";

import { Badge } from "@vidcastx/ui/components/badge";

import type { PlaylistSummary } from "#app/features/playlists/api/playlist-queries";
import { RelativeDate } from "#app/components/relative-date";
import { formatLength } from "#app/lib/format";

export function PlaylistVisibilityBadge({ visibility }: { visibility: "public" | "private" }) {
  return (
    <Badge variant="outline">
      {visibility === "public" ? <Globe01 className="text-quaternary" /> : <Lock01 className="text-quaternary" />}
      {visibility === "public" ? "Public" : "Private"}
    </Badge>
  );
}

/** A playlist as a stack of covers: its first video's poster, how many it holds and how long they run. */
export function PlaylistCard({ playlist }: { playlist: PlaylistSummary }) {
  return (
    <li className="group relative flex min-w-0 flex-col gap-3">
      <div className="relative pt-2.5">
        <span aria-hidden className="bg-quaternary/20 absolute inset-x-6 top-0 h-4 rounded-lg" />
        <span aria-hidden className="bg-quaternary/40 ring-background absolute inset-x-3 top-1 h-4 rounded-lg ring-2" />
        <div className="bg-media-placeholder ring-background relative aspect-video overflow-hidden rounded-lg ring-2">
          {playlist.thumbnailUrl ? (
            <img
              src={playlist.thumbnailUrl}
              alt=""
              loading="lazy"
              className="size-full object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.02]"
            />
          ) : (
            <span className="text-muted-foreground flex size-full items-center justify-center">
              <Rows01 className="size-6" aria-hidden />
            </span>
          )}
          <span className="bg-media-chip text-media-fg absolute right-2 bottom-2 flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-xs font-medium tabular-nums">
            <Rows01 className="size-3" aria-hidden />
            {playlist.videoCount} {playlist.videoCount === 1 ? "video" : "videos"}
          </span>
        </div>
      </div>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Link
            to="/playlists/$playlistId"
            params={{ playlistId: playlist.id }}
            className="focus-visible:after:ring-ring/40 block truncate text-sm font-semibold outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-4"
          >
            {playlist.title}
          </Link>
          <p className="text-muted-foreground truncate text-xs">
            {playlist.duration > 0 ? `${formatLength(playlist.duration)} · ` : null}Updated{" "}
            <RelativeDate value={playlist.updatedAt} />
          </p>
        </div>
        <PlaylistVisibilityBadge visibility={playlist.visibility} />
      </div>
    </li>
  );
}
