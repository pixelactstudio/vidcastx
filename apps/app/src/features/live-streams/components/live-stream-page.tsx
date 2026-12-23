import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { SearchLg } from "@untitledui/icons";

import { buttonVariants } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@vidcastx/ui/components/tabs";
import { cn } from "@vidcastx/ui/lib/utils";

import type { LiveStream } from "#app/features/live-streams/api/live-stream-queries";
import type { ConfirmableAction } from "#app/features/live-streams/utils/live-status";
import type { StreamTab } from "#app/features/live-streams/utils/stream-tabs";
import { Breadcrumbs } from "#app/components/breadcrumbs";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { Notice } from "#app/components/notice";
import { liveLimitsQueryOptions, liveStreamQueryOptions } from "#app/features/live-streams/api/live-stream-queries";
import { ConnectPanel } from "#app/features/live-streams/components/connect-panel";
import { HealthCard } from "#app/features/live-streams/components/health-card";
import { LiveOffState } from "#app/features/live-streams/components/live-off-state";
import { LivePreview } from "#app/features/live-streams/components/live-preview";
import { SessionsList } from "#app/features/live-streams/components/sessions-list";
import { SimulcastTargetsSection } from "#app/features/live-streams/components/simulcast-targets-section";
import { StreamActions } from "#app/features/live-streams/components/stream-actions";
import { StreamConfirmDialog } from "#app/features/live-streams/components/stream-confirm-dialog";
import { StreamHeader } from "#app/features/live-streams/components/stream-header";
import { StreamSettingsPanel } from "#app/features/live-streams/components/stream-settings-panel";
import { useNow } from "#app/features/live-streams/hooks/use-now";
import { isLiveStatus } from "#app/features/live-streams/utils/live-status";
import { STREAM_TABS } from "#app/features/live-streams/utils/stream-tabs";
import { useActiveOrg, useCanManage } from "#app/features/organizations";
import { ApiError } from "#app/lib/api-error";

const TAB_LABELS = { sessions: "Sessions", connect: "Connect", settings: "Settings" } as const;

/** What the picture under the head is, in the words of the state the stream is in. */
function previewCaption(stream: LiveStream): string {
  if (stream.status === "disabled") return "What viewers see while the stream is disabled.";
  if (stream.status === "disconnected") return "What viewers see. It goes on by itself when the encoder is back.";
  if (stream.status !== "active") return "What viewers see. It starts by itself when the stream goes live.";
  return `What viewers see, about ${stream.latency === "low" ? "2 to 4" : "6 to 10"} seconds behind.`;
}

function StateNotice({ stream }: { stream: LiveStream }) {
  if (stream.status === "disconnected") {
    return (
      <Notice kind="warning" title="The encoder dropped">
        The session stays open for {stream.reconnectWindowSeconds} seconds. If the encoder comes back in time, the same
        session and recording go on.
      </Notice>
    );
  }
  if (stream.status === "disabled") {
    return (
      <Notice title="This live stream is disabled">
        Encoders are refused until somebody enables it. Viewers see the stream as unavailable.
      </Notice>
    );
  }
  return null;
}

interface StreamViewProps {
  stream: LiveStream;
  now: number;
  /** The tab the address asks for. */
  tab?: StreamTab;
  onTabChange?: (tab: StreamTab) => void;
}

/**
 * Every state keeps the same places: the player and its tabs, with health and simulcast beside them. Only the
 * tab that opens first differs, and it does not move when the state changes.
 */
function StreamView({ stream, now, tab, onTabChange }: StreamViewProps) {
  const canManage = useCanManage();
  const [confirming, setConfirming] = useState<ConfirmableAction | null>(null);
  const [picked, setPicked] = useState<StreamTab>(() => tab ?? (stream.status === "idle" ? "connect" : "sessions"));
  const live = isLiveStatus(stream.status);

  return (
    <div className="flex flex-col gap-5">
      <StreamHeader stream={stream} now={now} actions={<StreamActions stream={stream} onConfirm={setConfirming} />} />
      <StateNotice stream={stream} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_22.5rem] xl:grid-rows-[auto_1fr]">
        <section aria-label="Preview" className="flex min-w-0 flex-col gap-2">
          <div className="overflow-hidden rounded-xl">
            <LivePreview stream={stream} />
          </div>
          <p className="text-muted-foreground text-xs max-md:hidden">{previewCaption(stream)}</p>
          <div className="flex justify-end gap-2 pt-1 md:hidden">
            <StreamActions stream={stream} onConfirm={setConfirming} phone />
          </div>
        </section>
        <div
          className={cn(
            "grid content-start gap-6 md:grid-cols-2 xl:col-start-2 xl:row-span-2 xl:row-start-1 xl:grid-cols-1",
            // While it is live, how it is doing comes first; else the way to connect does.
            !live && "max-xl:order-last",
          )}
        >
          <HealthCard stream={stream} />
          <SimulcastTargetsSection liveStreamId={stream.id} />
        </div>
        <Tabs
          value={picked}
          onValueChange={(value: unknown) => {
            const next = STREAM_TABS.find((entry) => entry === value);
            if (!next) return;
            setPicked(next);
            onTabChange?.(next);
          }}
          className="min-w-0 gap-6"
        >
          <TabsList>
            {STREAM_TABS.map((value) => (
              <TabsTrigger key={value} value={value}>
                {TAB_LABELS[value]}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="sessions">
            <SessionsList stream={stream} now={now} />
          </TabsContent>
          <TabsContent value="connect">
            <ConnectPanel stream={stream} canManage={canManage} />
          </TabsContent>
          <TabsContent value="settings">
            <StreamSettingsPanel stream={stream} />
          </TabsContent>
        </Tabs>
      </div>
      <StreamConfirmDialog
        stream={stream}
        action={confirming}
        onClose={() => {
          setConfirming(null);
        }}
      />
    </div>
  );
}

function CardSkeleton() {
  return (
    <div className="border-border flex flex-col gap-3 rounded-xl border p-5">
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-3 w-full" />
      <Skeleton className="h-3 w-2/3" />
      <Skeleton className="h-3 w-4/5" />
    </div>
  );
}

/** The loaded page's places in grey: head, player, tabs with their rows, and the two cards. */
function PageSkeleton() {
  return (
    <div className="flex flex-col gap-5">
      <Breadcrumbs items={[{ label: "Live streams", to: "/live/streams" }]} />
      <div role="status" aria-label="Loading the live stream" className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-4 w-48" />
        </div>
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22.5rem]">
          <div className="flex flex-col gap-4">
            <Skeleton className="aspect-video w-full rounded-xl" />
            <Skeleton className="h-8 w-64" />
            <div className="flex flex-col">
              {[0, 1, 2, 3].map((row) => (
                <div key={row} className="border-border flex h-14 items-center justify-between border-b">
                  <Skeleton className="h-3 w-1/3" />
                  <Skeleton className="h-3 w-20" />
                </div>
              ))}
            </div>
          </div>
          <div className="grid content-start gap-6">
            <CardSkeleton />
            <CardSkeleton />
          </div>
        </div>
      </div>
    </div>
  );
}

/** With live streaming off, every live route answers 404: the server's limits tell that apart from a lost stream. */
function NotFound() {
  const { id: orgId } = useActiveOrg();
  const limits = useQuery({ ...liveLimitsQueryOptions(orgId, true), retry: false });
  if (limits.isPending) return <PageSkeleton />;
  if (limits.error instanceof ApiError && limits.error.status === 404) return <LiveOffState />;
  return (
    <div className="flex flex-col gap-5">
      <Breadcrumbs items={[{ label: "Live streams", to: "/live/streams" }]} />
      <EmptyState
        icon={SearchLg}
        destructive
        title="Live stream not found"
        description="It was deleted, or it belongs to another organization."
      >
        <Link to="/live/streams" className={cn(buttonVariants({ variant: "outline" }))}>
          All live streams
        </Link>
      </EmptyState>
    </div>
  );
}

/** One live stream: what viewers see, how the signal is doing, its sessions, how to connect and its settings. */
export function LiveStreamPage({
  liveStreamId,
  tab,
  onTabChange,
}: {
  liveStreamId: string;
  tab?: StreamTab;
  onTabChange?: (tab: StreamTab) => void;
}) {
  const { id: orgId } = useActiveOrg();
  const query = useQuery(liveStreamQueryOptions(orgId, liveStreamId));
  const now = useNow(query.data !== undefined && isLiveStatus(query.data.status));

  if (query.data) return <StreamView stream={query.data} now={now} tab={tab} onTabChange={onTabChange} />;
  if (query.isPending) return <PageSkeleton />;
  if (query.error instanceof ApiError && query.error.status === 404) return <NotFound />;
  return (
    <div className="flex flex-col gap-5">
      <Breadcrumbs items={[{ label: "Live streams", to: "/live/streams" }]} />
      <ErrorState
        title="Could not load the live stream"
        error={query.error}
        description="The server did not answer. The stream itself goes on."
        onRetry={() => {
          void query.refetch();
        }}
      />
    </div>
  );
}
