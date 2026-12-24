import type { ReactNode } from "react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, AlertTriangle, CheckCircle, ChevronDown, Loading01 } from "@untitledui/icons";

import { Badge } from "@vidcastx/ui/components/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@vidcastx/ui/components/collapsible";

import type { LiveStream } from "#app/features/live-streams/api/live-stream-queries";
import type { BitrateSample } from "#app/features/live-streams/utils/bitrate";
import type { HealthSample, HealthWarning } from "#app/features/live-streams/utils/health";
import { AreaChart } from "#app/components/area-chart";
import { liveHealthQueryOptions } from "#app/features/live-streams/api/live-stream-queries";
import { bitrateChart } from "#app/features/live-streams/utils/bitrate";
import { healthReadings, healthWarnings, measuredAgo } from "#app/features/live-streams/utils/health";
import { isLiveStatus } from "#app/features/live-streams/utils/live-status";
import { useActiveOrg } from "#app/features/organizations";
import { chartTicks } from "#app/lib/chart-scale";

function BitrateHistory({ samples }: { samples: readonly BitrateSample[] }) {
  const { points, dip } = bitrateChart(samples);
  return (
    <Collapsible>
      <CollapsibleTrigger className="group/history text-muted-foreground hover:text-foreground focus-visible:ring-ring flex items-center gap-1 rounded-xs text-xs font-medium outline-none focus-visible:ring-2 pointer-coarse:min-h-11">
        <ChevronDown aria-hidden className="size-3.5 group-data-panel-open/history:rotate-180" />
        Bitrate, last 10 minutes
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-2 pt-3">
        <AreaChart
          label="Bitrate over the last 10 minutes"
          points={points}
          ticks={chartTicks(Math.max(...points.map((point) => point.value)))}
          formatTick={String}
          axis={[]}
        />
        <p className="text-muted-foreground flex flex-wrap justify-between gap-2 text-xs">
          <span>Mb/s</span>
          {dip ? <span>{dip}</span> : null}
        </p>
      </CollapsibleContent>
    </Collapsible>
  );
}

function Warnings({ warnings }: { warnings: HealthWarning[] }) {
  if (warnings.length === 0) return null;
  return (
    <ul className="flex flex-col gap-3">
      {warnings.map((warning) => (
        <li key={warning.id} className="flex gap-2">
          <AlertTriangle aria-hidden className="text-warning size-5 shrink-0" />
          <span className="flex flex-col">
            <span className="text-foreground font-medium">{warning.title}</span>
            <span className="text-muted-foreground">{warning.text}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function Readings({ health, framesInError }: { health: HealthSample; framesInError: number | null }) {
  const warned = new Set<string>(healthWarnings(health).map((warning) => warning.id));
  return (
    <>
      <dl className="grid grid-cols-2 gap-4">
        {healthReadings(health).map((reading) => (
          <div key={reading.id} className="flex flex-col gap-0.5">
            <dt className="text-muted-foreground text-xs">{reading.label}</dt>
            <dd className="text-foreground flex items-center gap-1.5 font-medium tabular-nums">
              {reading.value}
              {warned.has(reading.id) ? (
                <AlertTriangle aria-label="Needs a change" className="text-warning size-4" />
              ) : null}
            </dd>
          </div>
        ))}
        {framesInError ? (
          <div className="flex flex-col gap-0.5">
            <dt className="text-muted-foreground text-xs">Frames in error</dt>
            <dd className="text-foreground font-medium tabular-nums">{framesInError.toLocaleString("en-US")}</dd>
          </div>
        ) : null}
      </dl>
      <p className="text-muted-foreground text-xs">{measuredAgo(health.measuredAt, new Date())}</p>
    </>
  );
}

function HealthBadge({ health, lost }: { health: HealthSample; lost: boolean }) {
  if (lost) {
    return (
      <Badge variant="warning">
        <AlertCircle />
        No signal
      </Badge>
    );
  }
  const count = healthWarnings(health).length;
  return count === 0 ? (
    <Badge variant="success">
      <CheckCircle />
      Healthy
    </Badge>
  ) : (
    <Badge variant="warning">
      <AlertTriangle />
      {count === 1 ? "1 warning" : `${String(count)} warnings`}
    </Badge>
  );
}

function Measuring() {
  return (
    <p role="status" className="text-muted-foreground flex items-center gap-2">
      <Loading01 aria-hidden className="size-4 motion-safe:animate-spin" />
      Measuring the encoder's stream…
    </p>
  );
}

function HealthFrame({ badge, children }: { badge?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label="Stream health" className="border-border flex flex-col gap-4 rounded-xl border p-5 text-sm">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-foreground text-base font-semibold">Stream health</h2>
        {badge}
      </div>
      {children}
    </section>
  );
}

/** What the encoder sends, asked while the stream has a session. A lost encoder leaves its last numbers. */
function LiveHealth({ stream }: { stream: LiveStream }) {
  const { id: orgId } = useActiveOrg();
  const health = useQuery(liveHealthQueryOptions(orgId, stream.id, true));
  const measured = health.data?.health ?? null;
  const [last, setLast] = useState(measured);
  if (measured && measured !== last) setLast(measured);

  // Not `isLoadingError`: each poll after a failed first read would swap this for "Measuring" again.
  if (health.data === undefined && health.errorUpdateCount > 0) {
    return (
      <HealthFrame>
        <p className="text-muted-foreground">Health is unavailable right now. The stream itself is not affected.</p>
      </HealthFrame>
    );
  }
  const lost = stream.status === "disconnected";
  const sample = lost ? last : measured;
  if (stream.status === "connected" || !sample) {
    return (
      <HealthFrame>
        <Measuring />
        {stream.status === "connected" ? (
          <p className="text-muted-foreground">
            An encoder is connected. Viewers can watch once the first segments are ready.
          </p>
        ) : null}
      </HealthFrame>
    );
  }
  const history = health.data?.bitrateHistory ?? [];
  return (
    <HealthFrame badge={<HealthBadge health={sample} lost={lost} />}>
      {lost ? (
        <p className="text-muted-foreground">The last numbers before the encoder dropped.</p>
      ) : (
        <Warnings warnings={healthWarnings(sample)} />
      )}
      <Readings health={sample} framesInError={health.data?.framesInError ?? null} />
      {history.length > 1 ? <BitrateHistory samples={history} /> : null}
    </HealthFrame>
  );
}

export function HealthCard({ stream }: { stream: LiveStream }) {
  if (isLiveStatus(stream.status)) return <LiveHealth stream={stream} />;
  return (
    <HealthFrame>
      <p className="text-muted-foreground">
        {stream.status === "disabled"
          ? "The stream is disabled. Nothing is measured."
          : "No encoder is connected. Bitrate, frame rate, resolution and keyframe interval appear here while one is streaming."}
      </p>
    </HealthFrame>
  );
}
