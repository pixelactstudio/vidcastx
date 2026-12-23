import type { ReactNode } from "react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Link01, Upload01 } from "@untitledui/icons";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import { PageHeader } from "#app/components/page-header";
import { env } from "#app/env";
import {
  formatChange,
  organizationAnalyticsQueryOptions,
  organizationUsageQueryOptions,
} from "#app/features/analytics";
import { ApiCard } from "#app/features/home/components/api-card";
import { GettingStartedCard } from "#app/features/home/components/getting-started-card";
import { LiveNowCard } from "#app/features/home/components/live-now-card";
import { MembersCard } from "#app/features/home/components/members-card";
import { PipelineCard } from "#app/features/home/components/pipeline-card";
import { RecentVideosCard } from "#app/features/home/components/recent-videos-card";
import { firstName } from "#app/features/home/utils/checklist";
import { greetingFor } from "#app/features/home/utils/greeting";
import { liveStreamsQueryOptions } from "#app/features/live-streams";
import { useActiveOrg, useCanEdit, useCanManage } from "#app/features/organizations";
import { useCreateActions } from "#app/features/shell";
import { videoCountQueryOptions, videoListQueryOptions } from "#app/features/videos";
import { ApiError } from "#app/lib/api-error";
import { formatBytes, formatCompact } from "#app/lib/format";
import { useHydrated } from "#app/lib/use-hydrated";

const WEEK_MS = 7 * 86_400_000;
const MINUTE_MS = 60_000;
const VIEWS_WINDOW = "28";
/** Enough for six cards and to find what is still in the pipeline. */
const RECENT_LIMIT = 12;

interface MetricProps {
  label: string;
  /** `undefined` while loading, `null` when it cannot be shown. */
  value: string | null | undefined;
  badge?: ReactNode;
  /** The link that covers the tile. */
  children: ReactNode;
}

function Metric({ label, value, badge, children }: MetricProps) {
  return (
    <div className="bg-card hover:border-input relative flex flex-col gap-2 rounded-xl border p-5 shadow-xs transition-colors">
      <p className="text-muted-foreground text-sm font-medium">{label}</p>
      <div className="flex items-end justify-between gap-2">
        {value === undefined ? (
          <Skeleton className="h-9 w-20" />
        ) : (
          <p className="text-3xl leading-9 font-semibold tracking-[-0.02em] tabular-nums">{value ?? "—"}</p>
        )}
        {badge}
      </div>
      {children}
    </div>
  );
}

const TILE_LINK =
  "focus-visible:after:ring-ring/40 outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-4";

function VideosMetric() {
  const { id: orgId } = useActiveOrg();
  // To the minute, so the query keeps one key while the page is open.
  const [weekAgo] = useState(() => new Date(Math.floor((Date.now() - WEEK_MS) / MINUTE_MS) * MINUTE_MS).toISOString());
  const total = useQuery(videoCountQueryOptions(orgId));
  const week = useQuery(videoListQueryOptions(orgId, { page: 1, limit: 1, createdAfter: weekAgo }));
  const added = week.data?.total ?? 0;
  return (
    <Metric
      label="Videos"
      value={total.isError ? null : total.data?.toLocaleString("en-US")}
      badge={added > 0 ? <Badge variant="success">+{added.toLocaleString("en-US")} this week</Badge> : null}
    >
      <Link to="/videos" aria-label="All videos" className={TILE_LINK} />
    </Metric>
  );
}

function ViewsMetric() {
  const { id: orgId, folderLimited } = useActiveOrg();
  // Analytics name videos from every folder: someone limited to some folders cannot read them.
  const analytics = useQuery({
    ...organizationAnalyticsQueryOptions(orgId, VIEWS_WINDOW),
    enabled: !folderLimited,
    retry: false,
  });
  const previous = analytics.data?.previousTotals;
  const change = analytics.data && previous ? formatChange(analytics.data.totals.views, previous.views) : null;
  return (
    <Metric
      label={`Views · ${VIEWS_WINDOW} days`}
      value={folderLimited || analytics.isError ? null : analytics.data && formatCompact(analytics.data.totals.views)}
      badge={change ? <Badge variant={change.startsWith("-") ? "destructive" : "success"}>{change}</Badge> : null}
    >
      <Link to="/analytics" aria-label="Analytics" className={TILE_LINK} />
    </Metric>
  );
}

function StorageMetric() {
  const { id: orgId } = useActiveOrg();
  const usage = useQuery({ ...organizationUsageQueryOptions(orgId, "this-month"), retry: false });
  return (
    <Metric
      label="Storage"
      value={usage.isError ? null : usage.data && formatBytes(usage.data.storage.bytes ?? 0)}
      badge={<Badge variant="secondary">S3 · self-hosted</Badge>}
    >
      <Link to="/settings/usage" aria-label="Usage" className={TILE_LINK} />
    </Metric>
  );
}

function ProcessingMetric() {
  const { id: orgId } = useActiveOrg();
  const processing = useQuery(videoCountQueryOptions(orgId, "processing"));
  const queued = useQuery(videoCountQueryOptions(orgId, "queued"));
  return (
    <Metric
      label="Processing now"
      value={processing.isError ? null : processing.data?.toLocaleString("en-US")}
      badge={queued.data ? <Badge>{queued.data.toLocaleString("en-US")} queued</Badge> : null}
    >
      <Link to="/videos" search={{ status: "processing" }} aria-label="Videos processing" className={TILE_LINK} />
    </Metric>
  );
}

/** The greeting follows the viewer's clock, which the server does not know. */
function useGreeting(name: string): string {
  const hydrated = useHydrated();
  const greeting = hydrated ? greetingFor(new Date().getHours()) : "Welcome back";
  return name ? `${greeting}, ${name}` : greeting;
}

/** The signed-in landing page: what is in the library, what is processing or live, and what to do next. */
export function HomePage({ userName }: { userName: string }) {
  const { id: orgId, name: orgName } = useActiveOrg();
  const canManage = useCanManage();
  const canEdit = useCanEdit();
  const actions = useCreateActions();
  const total = useQuery(videoCountQueryOptions(orgId));
  const recent = useQuery(videoListQueryOptions(orgId, { page: 1, limit: RECENT_LIMIT }));
  const live = useQuery({ ...liveStreamsQueryOptions(orgId), retry: false });
  const liveOff = live.error instanceof ApiError && live.error.status === 404;
  const streams = live.data?.liveStreams;
  const title = useGreeting(firstName(userName));

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={title}
        description={`${orgName} · self-hosted on ${new URL(env.VITE_APP_URL).host}`}
        actions={
          canEdit ? (
            <>
              <Button
                variant="outline"
                onClick={() => {
                  actions.upload("url");
                }}
              >
                <Link01 />
                Import from URL
              </Button>
              <Button
                onClick={() => {
                  actions.upload("file");
                }}
              >
                <Upload01 />
                Upload
              </Button>
            </>
          ) : undefined
        }
      />

      <section
        aria-label="At a glance"
        className="grid gap-4 sm:grid-cols-2 xl:auto-cols-fr xl:grid-flow-col xl:grid-cols-none"
      >
        <VideosMetric />
        <ViewsMetric />
        {canManage ? <StorageMetric /> : null}
        <ProcessingMetric />
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_21.5rem]">
        <div className="flex min-w-0 flex-col gap-6">
          <GettingStartedCard
            videos={total.data ?? null}
            canManage={canManage}
            liveOff={liveOff}
            streams={streams?.length ?? null}
          />
          <RecentVideosCard recent={recent} />
          <ApiCard />
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          {liveOff ? null : <LiveNowCard streams={streams} pending={live.isPending} />}
          <PipelineCard videos={recent.data?.videos ?? []} />
          <MembersCard />
        </div>
      </div>
    </div>
  );
}
