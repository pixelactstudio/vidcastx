import { Link } from "@tanstack/react-router";
import { Camera01, LinkExternal01 } from "@untitledui/icons";

import { buttonVariants } from "@vidcastx/ui/components/button";

import type { LiveStream } from "#app/features/live-streams/api/live-stream-queries";
import { CopyButton } from "#app/components/copy-button";
import { PageHeader } from "#app/components/page-header";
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
    <PageHeader
      crumbs={[{ label: "Live streams", to: "/live/streams" }]}
      title={stream.name}
      badges={<LiveStatusBadge status={stream.status} />}
      facts={
        <>
          <span className="flex items-center gap-1">
            <code className="bg-secondary rounded-sm border px-1.5 py-0.5 font-mono text-xs">{stream.id}</code>
            <CopyButton value={stream.id} label="Copy stream ID" iconOnly />
          </span>
          {facts(stream, now).map((fact) => (
            <span key={fact}>{fact}</span>
          ))}
        </>
      }
      actions={
        <>
          <a
            href={`/v/${stream.playbackId}`}
            target="_blank"
            rel="noreferrer"
            className={buttonVariants({ variant: "outline" })}
          >
            <LinkExternal01 />
            Watch page
          </a>
          {canManage && stream.mode === "standard" && stream.status !== "disabled" ? (
            <Link
              to="/live/$liveStreamId/broadcast"
              params={{ liveStreamId: stream.id }}
              className={buttonVariants({ variant: "outline" })}
            >
              <Camera01 />
              Broadcast from browser
            </Link>
          ) : null}
          {canManage ? <StreamActions stream={stream} /> : null}
        </>
      }
    />
  );
}
