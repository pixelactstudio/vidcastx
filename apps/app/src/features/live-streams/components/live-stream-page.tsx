import { useQuery } from "@tanstack/react-query";

import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@vidcastx/ui/components/tabs";

import type { LiveStream } from "#app/features/live-streams/api/live-stream-queries";
import { ErrorState } from "#app/components/error-state";
import { liveStreamQueryOptions } from "#app/features/live-streams/api/live-stream-queries";
import { simulcastTargetsQueryOptions } from "#app/features/live-streams/api/simulcast-queries";
import { ConnectCard } from "#app/features/live-streams/components/connect-card";
import { HealthCard } from "#app/features/live-streams/components/health-card";
import { LiveCaptionsCard } from "#app/features/live-streams/components/live-captions-card";
import { LiveOffState } from "#app/features/live-streams/components/live-off-state";
import { LiveStreamSettings } from "#app/features/live-streams/components/live-stream-settings";
import { SessionsCard, SessionsSummary } from "#app/features/live-streams/components/sessions-card";
import { SimulcastTargetsSection } from "#app/features/live-streams/components/simulcast-targets-section";
import { StreamHeader } from "#app/features/live-streams/components/stream-header";
import { StreamScreen } from "#app/features/live-streams/components/stream-screen";
import { useNow } from "#app/features/live-streams/hooks/use-now";
import { isLiveStatus } from "#app/features/live-streams/utils/live-status";
import { useActiveOrg, useCanManage } from "#app/features/organizations";
import { ApiError } from "#app/lib/api-error";
import { usePageCrumbs } from "#app/lib/page-crumbs";

function PageSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-6 w-64" />
      <Skeleton className="aspect-video w-full max-w-3xl" />
    </div>
  );
}

function TabCount({ value }: { value: number | undefined }) {
  if (value === undefined) return null;
  return <span className="bg-secondary rounded-full border px-2 text-xs tabular-nums">{value}</span>;
}

function StreamTabs({ stream, now }: { stream: LiveStream; now: number }) {
  const { id: orgId } = useActiveOrg();
  const canManage = useCanManage();
  const targets = useQuery(simulcastTargetsQueryOptions(orgId, stream.id));

  return (
    <Tabs defaultValue="overview" className="gap-6">
      <TabsList variant="line" className="w-full justify-start overflow-x-auto">
        <TabsTrigger value="overview" className="flex-none">
          Overview
        </TabsTrigger>
        <TabsTrigger value="sessions" className="flex-none">
          Sessions
          <TabCount value={stream.sessionCount} />
        </TabsTrigger>
        <TabsTrigger value="simulcast" className="flex-none">
          Simulcast
          <TabCount value={targets.data?.length} />
        </TabsTrigger>
        <TabsTrigger value="settings" className="flex-none">
          Settings
        </TabsTrigger>
      </TabsList>
      <TabsContent value="overview">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-6">
            <section aria-label="Preview">
              <StreamScreen stream={stream} now={now} />
            </section>
            <HealthCard stream={stream} />
            <ConnectCard stream={stream} canManage={canManage} />
          </div>
          <div className="flex min-w-0 flex-col gap-6">
            <SessionsSummary stream={stream} />
            <SimulcastTargetsSection liveStreamId={stream.id} />
            <LiveCaptionsCard stream={stream} />
          </div>
        </div>
      </TabsContent>
      <TabsContent value="sessions">
        <SessionsCard stream={stream} />
      </TabsContent>
      <TabsContent value="simulcast" className="max-w-3xl">
        <SimulcastTargetsSection liveStreamId={stream.id} />
      </TabsContent>
      <TabsContent value="settings">
        <LiveStreamSettings stream={stream} />
      </TabsContent>
    </Tabs>
  );
}

/** One live stream: connect an encoder, watch its health and preview, manage its sessions and its simulcast targets. */
export function LiveStreamPage({ liveStreamId }: { liveStreamId: string }) {
  const { id: orgId } = useActiveOrg();
  const query = useQuery(liveStreamQueryOptions(orgId, liveStreamId));
  const now = useNow(query.data !== undefined && isLiveStatus(query.data.status));
  usePageCrumbs(query.data ? [{ label: "Live streams", to: "/live/streams" }, { label: query.data.name }] : null);

  if (query.isPending) return <PageSkeleton />;
  if (query.isError) {
    const notFound = query.error instanceof ApiError && query.error.status === 404;
    return (
      <div className="flex flex-col gap-4">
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

  return (
    <div className="flex flex-col gap-6">
      <StreamHeader stream={query.data} now={now} />
      <StreamTabs stream={query.data} now={now} />
    </div>
  );
}
