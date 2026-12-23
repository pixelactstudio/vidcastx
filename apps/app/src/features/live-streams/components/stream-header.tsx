import type { ReactNode } from "react";

import type { LiveStream } from "#app/features/live-streams/api/live-stream-queries";
import { PageHeader } from "#app/components/page-header";
import { StatusBadge } from "#app/components/status-badge";
import { LiveStatusBadge } from "#app/features/live-streams/components/live-status-badge";
import { isLiveStatus, LIVE_STATUS_LABELS } from "#app/features/live-streams/utils/live-status";
import { lastLive, sessionSeconds, visibilityLabel } from "#app/features/live-streams/utils/stream-labels";
import { formatDuration, formatTime } from "#app/lib/format";

/** What the stream is doing: how long it has been live, or when it last was. */
export function StreamActivity({ stream, now }: { stream: LiveStream; now: number }) {
  const last = stream.lastSession;
  if (!isLiveStatus(stream.status)) {
    if (!last) return <span>Never live yet</span>;
    const when = lastLive(last, now);
    return (
      <span>
        Last live <span className="max-md:hidden">{when.full}</span>
        <span className="md:hidden">{when.short}</span>
      </span>
    );
  }
  if (stream.status === "connected") return last ? <span>Session started {formatTime(last.startedAt)}</span> : null;
  return (
    <>
      {last ? (
        <>
          <span className="tabular-nums">Live for {formatDuration(sessionSeconds(last, now))}</span>
          <span aria-hidden className="max-md:hidden">
            ·
          </span>
          <span className="max-md:hidden">Started {formatTime(last.startedAt)}</span>
        </>
      ) : null}
      {stream.viewers === null ? null : (
        <>
          {last ? <span aria-hidden>·</span> : null}
          <span className="tabular-nums">{stream.viewers.toLocaleString("en-US")} watching</span>
        </>
      )}
    </>
  );
}

export function StreamHeader({ stream, now, actions }: { stream: LiveStream; now: number; actions: ReactNode }) {
  return (
    <PageHeader
      crumbs={[{ label: "Live streams", to: "/live/streams" }]}
      title={stream.name}
      badges={<LiveStatusBadge status={stream.status} className="max-md:hidden" />}
      facts={
        <>
          {/* On a phone the state stands with the other facts; the suite waits on the one by the title. */}
          <StatusBadge status={LIVE_STATUS_LABELS[stream.status]} className="md:hidden" />
          <StatusBadge status={visibilityLabel(stream.visibility)} />
          <StreamActivity stream={stream} now={now} />
        </>
      }
      actions={actions}
      actionsFromMd
    />
  );
}
