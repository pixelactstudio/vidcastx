import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, Radio } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { buttonVariants } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { liveStreamQueryOptions } from "#app/features/live-streams/api/live-stream-queries";
import { ConnectCard } from "#app/features/live-streams/components/connect-card";
import { HealthCard } from "#app/features/live-streams/components/health-card";
import { LiveOffState } from "#app/features/live-streams/components/live-off-state";
import { LivePreview } from "#app/features/live-streams/components/live-preview";
import { LiveStatusBadge } from "#app/features/live-streams/components/live-status-badge";
import { LiveStreamSettingsCard } from "#app/features/live-streams/components/live-stream-settings-card";
import { SessionsCard } from "#app/features/live-streams/components/sessions-card";
import { SimulcastTargetsSection } from "#app/features/live-streams/components/simulcast-targets-section";
import { StreamActions } from "#app/features/live-streams/components/stream-actions";
import { useActiveOrg, useCanManage } from "#app/features/organizations";
import { ApiError } from "#app/lib/api-error";

function BackToLiveStreams() {
  return (
    <Link
      to="/live/streams"
      className="text-muted-foreground hover:text-foreground flex items-center gap-1 self-start text-xs underline-offset-4 hover:underline"
    >
      <ArrowLeft className="size-3" />
      Back to live streams
    </Link>
  );
}

function PageSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-6 w-64" />
      <Skeleton className="aspect-video w-full max-w-3xl" />
    </div>
  );
}

/** One live stream: connect an encoder, watch its health and preview, manage its sessions and its simulcast targets. */
export function LiveStreamPage({ liveStreamId }: { liveStreamId: string }) {
  const { id: orgId } = useActiveOrg();
  const canManage = useCanManage();
  const query = useQuery(liveStreamQueryOptions(orgId, liveStreamId));

  if (query.isPending) return <PageSkeleton />;
  if (query.isError) {
    const notFound = query.error instanceof ApiError && query.error.status === 404;
    return (
      <div className="flex flex-col gap-4">
        <BackToLiveStreams />
        {notFound ? (
          <>
            <ErrorState title="Live stream not found" error={query.error} />
            <LiveOffState />
          </>
        ) : (
          <ErrorState
            title="Could not load the live stream"
            error={query.error}
            onRetry={() => {
              void query.refetch();
            }}
          />
        )}
      </div>
    );
  }

  const stream = query.data;
  return (
    <div className="flex flex-col gap-4">
      <BackToLiveStreams />
      <PageHeader
        title={stream.name}
        actions={
          <>
            <LiveStatusBadge status={stream.status} />
            <Badge variant="outline">{stream.visibility === "public" ? "Public" : "Private"}</Badge>
            {canManage && stream.mode === "standard" && stream.status !== "disabled" ? (
              <Link
                to="/live/$liveStreamId/broadcast"
                params={{ liveStreamId: stream.id }}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <Radio />
                Go live from the browser
              </Link>
            ) : null}
            {canManage ? <StreamActions stream={stream} /> : null}
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <section aria-label="Preview">
            <LivePreview stream={stream} />
          </section>
          <SessionsCard stream={stream} />
          <SimulcastTargetsSection liveStreamId={stream.id} />
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <HealthCard stream={stream} />
          <ConnectCard stream={stream} canManage={canManage} />
          <LiveStreamSettingsCard stream={stream} canManage={canManage} />
        </div>
      </div>
    </div>
  );
}
