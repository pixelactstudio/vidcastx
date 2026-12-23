import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Signal01 } from "@untitledui/icons";

import { Alert, AlertDescription } from "@vidcastx/ui/components/alert";
import { Badge } from "@vidcastx/ui/components/badge";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Spinner } from "@vidcastx/ui/components/spinner";

import type { LiveStream } from "#app/features/live-streams/api/live-stream-queries";
import type { BitrateSample } from "#app/features/live-streams/utils/bitrate";
import type { HealthSample } from "#app/features/live-streams/utils/health";
import { AreaChart } from "#app/components/area-chart";
import { EmptyState } from "#app/components/empty-state";
import { liveHealthQueryOptions } from "#app/features/live-streams/api/live-stream-queries";
import { bitrateChart } from "#app/features/live-streams/utils/bitrate";
import { healthCells, healthWarnings, measuredAgo } from "#app/features/live-streams/utils/health";
import { isLiveStatus } from "#app/features/live-streams/utils/live-status";
import { useActiveOrg } from "#app/features/organizations";
import { chartTicks } from "#app/lib/chart-scale";

function BitrateHistory({ samples }: { samples: readonly BitrateSample[] }) {
  const { points, dip } = bitrateChart(samples);
  return (
    <div className="flex flex-col gap-2">
      <AreaChart
        label="Bitrate over the last 10 minutes"
        points={points}
        ticks={chartTicks(Math.max(...points.map((point) => point.value)))}
        formatTick={String}
        axis={[]}
      />
      <p className="text-muted-foreground flex flex-wrap justify-between gap-2 text-xs">
        <span>Bitrate · last 10 min (Mb/s)</span>
        {dip ? <span>{dip}</span> : null}
      </p>
    </div>
  );
}

function Measurements({ health, framesInError }: { health: HealthSample; framesInError: number | null }) {
  return (
    <>
      <dl className="bg-border grid grid-cols-2 gap-px overflow-hidden rounded-lg border sm:grid-cols-5">
        {healthCells(health, framesInError).map((cell) => (
          <div key={cell.label} className="bg-card flex flex-col gap-1 p-3 last:max-sm:col-span-2">
            <dt className="text-muted-foreground text-xs">{cell.label}</dt>
            <dd className="text-lg font-semibold tabular-nums">
              {cell.value}
              {cell.unit ? <span className="text-muted-foreground ml-1 text-xs font-normal">{cell.unit}</span> : null}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-muted-foreground text-sm">{measuredAgo(health.measuredAt, new Date())}</p>
      {healthWarnings(health).map((warning) => (
        <Alert key={warning} variant="warning">
          <AlertTriangle />
          <AlertDescription>{warning}</AlertDescription>
        </Alert>
      ))}
    </>
  );
}

function HealthBadge({ health }: { health: HealthSample }) {
  return healthWarnings(health).length === 0 ? (
    <Badge variant="success">Healthy</Badge>
  ) : (
    <Badge variant="warning">Check the encoder</Badge>
  );
}

/** What the encoder sends while the stream is live, and its bitrate over the last 10 minutes. */
export function HealthCard({ stream }: { stream: LiveStream }) {
  const { id: orgId } = useActiveOrg();
  const live = isLiveStatus(stream.status);
  const health = useQuery(liveHealthQueryOptions(orgId, stream.id, live));
  const sample = live ? health.data?.health : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Stream health</CardTitle>
        <CardDescription>From the encoder, refreshed every 5 seconds.</CardDescription>
        {sample ? (
          <CardAction>
            <HealthBadge health={sample} />
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {live ? null : (
          <EmptyState
            bare
            icon={Signal01}
            title="No signal"
            description="Bitrate, frame rate and keyframes show here while the encoder is connected."
          />
        )}
        {live && health.isError ? (
          <p className="text-muted-foreground text-sm">Health is unavailable right now.</p>
        ) : null}
        {live && !health.isError && !sample ? (
          <p className="text-muted-foreground flex items-center gap-2 text-sm">
            <Spinner className="size-3" />
            Measuring the encoder's stream…
          </p>
        ) : null}
        {sample && health.data ? <Measurements health={sample} framesInError={health.data.framesInError} /> : null}
        {live && health.data && health.data.bitrateHistory.length > 1 ? (
          <BitrateHistory samples={health.data.bitrateHistory} />
        ) : null}
      </CardContent>
    </Card>
  );
}
