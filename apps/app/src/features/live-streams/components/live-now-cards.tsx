import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronRight, Eye, Signal01 } from "@untitledui/icons";

import { buttonVariants } from "@vidcastx/ui/components/button";
import { cn } from "@vidcastx/ui/lib/utils";

import type { LiveStream } from "#app/features/live-streams/api/live-stream-queries";
import { liveHealthQueryOptions } from "#app/features/live-streams/api/live-stream-queries";
import { LiveStatusBadge } from "#app/features/live-streams/components/live-status-badge";
import { useNow } from "#app/features/live-streams/hooks/use-now";
import { megabits } from "#app/features/live-streams/utils/bitrate";
import { healthWarnings } from "#app/features/live-streams/utils/health";
import { deliveryLabel, sessionSeconds, viewerCount } from "#app/features/live-streams/utils/stream-labels";
import { useActiveOrg } from "#app/features/organizations";
import { formatDuration } from "#app/lib/format";

/** The health check in a word; "Measuring" until the first sample is in. */
function healthWord(good: boolean | null): string {
  if (good === null) return "Measuring";
  return good ? "Healthy" : "Check the encoder";
}

function LiveCard({ stream, now }: { stream: LiveStream; now: number }) {
  const { id: orgId } = useActiveOrg();
  const health = useQuery(liveHealthQueryOptions(orgId, stream.id, true)).data?.health;
  const good = health ? healthWarnings(health).length === 0 : null;
  const facts = [
    healthWord(good),
    deliveryLabel(stream),
    ...(health && health.videoBitrateKbps !== null ? [megabits(health.videoBitrateKbps)] : []),
  ];

  return (
    <li className="bg-card flex flex-wrap items-center gap-4 rounded-xl border p-3 shadow-xs">
      <span className="bg-code text-code-foreground relative flex aspect-video w-40 shrink-0 items-center justify-center rounded-lg">
        <Signal01 aria-hidden className="size-6" />
        <span className="bg-media-chip text-media-fg absolute right-1.5 bottom-1.5 flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs">
          <Eye aria-hidden className="size-3" />
          {viewerCount(stream.viewers)}
        </span>
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="flex flex-wrap items-center gap-2">
          <LiveStatusBadge status={stream.status} />
          <span className="truncate font-semibold">{stream.name}</span>
        </p>
        <p className="text-muted-foreground text-sm">
          {viewerCount(stream.viewers)} watching
          {stream.lastSession ? ` · ${formatDuration(sessionSeconds(stream.lastSession, now))}` : ""}
        </p>
        <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
          <span
            aria-hidden
            className={cn("size-1.5 rounded-full", good === false ? "bg-status-active" : "bg-status-ready")}
          />
          {facts.join(" · ")}
        </p>
      </div>
      <Link
        to="/live/$liveStreamId"
        params={{ liveStreamId: stream.id }}
        aria-label={`Open ${stream.name}`}
        className={buttonVariants({ variant: "outline" })}
      >
        Open
        <ChevronRight />
      </Link>
    </li>
  );
}

/** The streams with an open session, above the table. */
export function LiveNowCards({ streams }: { streams: LiveStream[] }) {
  const now = useNow(streams.length > 0);
  if (streams.length === 0) return null;
  return (
    <ul aria-label="Live now" className="grid gap-4 xl:grid-cols-2">
      {streams.map((stream) => (
        <LiveCard key={stream.id} stream={stream} now={now} />
      ))}
    </ul>
  );
}
