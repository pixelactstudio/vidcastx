import { useQuery } from "@tanstack/react-query";
import { TriangleAlert } from "lucide-react";

import { Alert, AlertDescription } from "@vidcastx/ui/components/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";

import type { LiveStream } from "#app/features/live-streams/api/live-stream-queries";
import type { HealthSample } from "#app/features/live-streams/utils/health";
import { Spinner } from "#app/components/spinner";
import { liveHealthQueryOptions } from "#app/features/live-streams/api/live-stream-queries";
import { LiveStatusBadge } from "#app/features/live-streams/components/live-status-badge";
import { healthRows, healthWarnings, measuredAgo } from "#app/features/live-streams/utils/health";
import { isLiveStatus, LIVE_STATUS_DESCRIPTIONS } from "#app/features/live-streams/utils/live-status";
import { useActiveOrg } from "#app/features/organizations";

function Measurements({ health }: { health: HealthSample }) {
  const warnings = healthWarnings(health);
  return (
    <div className="flex flex-col gap-3">
      <dl className="grid grid-cols-2 gap-3">
        {healthRows(health).map((row) => (
          <div key={row.label} className="flex flex-col gap-0.5">
            <dt className="text-muted-foreground text-xs">{row.label}</dt>
            <dd className="text-sm font-medium tabular-nums">{row.value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-muted-foreground text-xs">{measuredAgo(health.measuredAt, new Date())}</p>
      {warnings.map((warning) => (
        <Alert key={warning}>
          <TriangleAlert />
          <AlertDescription>{warning}</AlertDescription>
        </Alert>
      ))}
    </div>
  );
}

function LiveHealth({ stream }: { stream: LiveStream }) {
  const { id: orgId } = useActiveOrg();
  const health = useQuery(liveHealthQueryOptions(orgId, stream.id, true));

  if (health.isError) {
    return <p className="text-muted-foreground text-xs">Health is unavailable right now.</p>;
  }
  if (!health.data?.health) {
    return (
      <p className="text-muted-foreground flex items-center gap-2 text-xs">
        <Spinner className="size-3" />
        Measuring the encoder's stream…
      </p>
    );
  }
  return <Measurements health={health.data.health} />;
}

/** The stream's status, and what the encoder sends while it is live. */
export function HealthCard({ stream }: { stream: LiveStream }) {
  const live = isLiveStatus(stream.status);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Status <LiveStatusBadge status={stream.status} />
        </CardTitle>
        <CardDescription>{LIVE_STATUS_DESCRIPTIONS[stream.status]}</CardDescription>
      </CardHeader>
      <CardContent>
        {live ? (
          <LiveHealth stream={stream} />
        ) : (
          <p className="text-muted-foreground text-xs">
            Bitrate, frame rate, resolution and keyframe interval appear here while an encoder is streaming.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
