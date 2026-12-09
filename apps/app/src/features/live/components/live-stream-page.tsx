import { useQuery } from "@tanstack/react-query";

import { Badge } from "@vidcastx/ui/components/badge";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { liveStreamQueryOptions } from "#app/features/live/api/live-queries";
import { SimulcastTargetsSection } from "#app/features/live/components/simulcast-targets-section";
import { LIVE_STREAM_STATUS_LABELS, liveStreamBadgeVariant } from "#app/features/live/utils/status";
import { useActiveOrg } from "#app/features/organizations";

/**
 * A live stream's page. Minimal for now: its name, status and playback ID,
 * and the simulcast section. The full stream page (ingest settings, health,
 * preview, sessions) is batch L6 and absorbs this one.
 */
export function LiveStreamPage({ liveStreamId }: { liveStreamId: string }) {
  const { id: orgId } = useActiveOrg();
  const stream = useQuery(liveStreamQueryOptions(orgId, liveStreamId));

  if (stream.isPending) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-6 w-64" />
        <Skeleton className="h-32 w-full max-w-3xl" />
      </div>
    );
  }
  if (stream.isError) {
    return (
      <ErrorState
        title="Could not load the live stream"
        error={stream.error}
        onRetry={() => {
          void stream.refetch();
        }}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={stream.data.name} description={`Playback ID ${stream.data.playbackId}`} />
      <div className="flex items-center gap-2">
        <Badge variant={liveStreamBadgeVariant(stream.data.status)}>
          {LIVE_STREAM_STATUS_LABELS[stream.data.status]}
        </Badge>
        <span className="text-muted-foreground text-xs">
          {stream.data.mode === "passthrough" ? "Passthrough" : "Standard quality ladder"}
        </span>
      </div>
      <SimulcastTargetsSection liveStreamId={liveStreamId} />
    </div>
  );
}
