import { Link } from "@tanstack/react-router";
import { Camera, ExternalLink } from "lucide-react";

import { buttonVariants } from "@vidcastx/ui/components/button";

import type { LiveStream } from "#app/features/live-streams/api/live-stream-queries";
import { CopyButton } from "#app/components/copy-button";
import { LiveStatusBadge } from "#app/features/live-streams/components/live-status-badge";
import { StreamActions } from "#app/features/live-streams/components/stream-actions";
import { isLiveStatus } from "#app/features/live-streams/utils/live-status";
import {
  deliveryLabel,
  peakViewersLabel,
  sessionLength,
  sessionSeconds,
  viewerCount,
  visibilityLabel,
} from "#app/features/live-streams/utils/stream-labels";
import { useCanManage } from "#app/features/organizations";
import { formatDate, formatDuration, formatRelative } from "#app/lib/format";

/** The facts under the title: what the stream is doing now, then how it is delivered. */
function facts(stream: LiveStream, now: number): string[] {
  const delivery = `${deliveryLabel(stream)} · ${visibilityLabel(stream.visibility)}`;
  const last = stream.lastSession;
  if (isLiveStatus(stream.status)) {
    const elapsed = last ? [`Live for ${formatDuration(sessionSeconds(last, now))}`] : [];
    return [...elapsed, `${viewerCount(stream.viewers)} watching`, delivery];
  }
  if (!last?.endedAt) return ["Never live", delivery];
  const peak = peakViewersLabel(last.peakViewers);
  return [
    `Ended ${formatRelative(last.endedAt, now)}`,
    peak ? `${sessionLength(last)} · ${peak}` : sessionLength(last),
    `Last live ${formatDate(last.startedAt, undefined)}`,
    delivery,
  ];
}

export function StreamHeader({ stream, now }: { stream: LiveStream; now: number }) {
  const canManage = useCanManage();
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-foreground truncate text-2xl font-semibold tracking-[-0.01em]">{stream.name}</h1>
          <LiveStatusBadge status={stream.status} />
        </div>
        <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="flex items-center gap-1">
            <code className="bg-secondary rounded-sm border px-1.5 py-0.5 font-mono text-xs">{stream.id}</code>
            <CopyButton value={stream.id} label="Copy stream ID" iconOnly />
          </span>
          {facts(stream, now).map((fact) => (
            <span key={fact}>{fact}</span>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <a
          href={`/v/${stream.playbackId}`}
          target="_blank"
          rel="noreferrer"
          className={buttonVariants({ variant: "outline" })}
        >
          <ExternalLink />
          Watch page
        </a>
        {canManage && stream.mode === "standard" && stream.status !== "disabled" ? (
          <Link
            to="/live/$liveStreamId/broadcast"
            params={{ liveStreamId: stream.id }}
            className={buttonVariants({ variant: "outline" })}
          >
            <Camera />
            Broadcast from browser
          </Link>
        ) : null}
        {canManage ? <StreamActions stream={stream} /> : null}
      </div>
    </div>
  );
}
