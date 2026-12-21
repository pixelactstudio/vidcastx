import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  BookOpen,
  CircleAlert,
  Clapperboard,
  KeyRound,
  Link2,
  LoaderCircle,
  Radio,
  Upload,
  Webhook,
} from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import { env } from "#app/env";
import { GettingStartedCard } from "#app/features/home/components/getting-started-card";
import { LiveNowCard } from "#app/features/home/components/live-now-card";
import { RecentVideosCard } from "#app/features/home/components/recent-videos-card";
import { firstName } from "#app/features/home/utils/checklist";
import { liveStreamsQueryOptions } from "#app/features/live-streams";
import { useActiveOrg, useCanManage } from "#app/features/organizations";
import { useCreateActions } from "#app/features/shell";
import { videoCountQueryOptions } from "#app/features/videos";
import { ApiError } from "#app/lib/api-error";

interface StatTileProps {
  label: string;
  icon: LucideIcon;
  value: number | null | undefined;
  hint: ReactNode;
  to: ReactNode;
  tone?: "default" | "danger";
}

function StatTile({ label, icon: Icon, value, hint, to, tone = "default" }: StatTileProps) {
  return (
    <Card size="sm" className="relative gap-3">
      <CardHeader>
        <CardDescription className="flex items-center gap-1.5">
          <Icon className="size-3.5" />
          {label}
        </CardDescription>
        <CardAction>{to}</CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-1">
        {value === undefined ? (
          <Skeleton className="h-7 w-12" />
        ) : (
          <p
            className={
              tone === "danger" && value
                ? "text-destructive text-2xl font-semibold tabular-nums"
                : "text-2xl font-semibold tabular-nums"
            }
          >
            {value === null ? "—" : value.toLocaleString("en-US")}
          </p>
        )}
        <p className="text-muted-foreground text-xs">{hint}</p>
      </CardContent>
    </Card>
  );
}

/** A tile's link covers the whole tile; its arrow sits in the corner. */
const TILE_LINK = "text-muted-foreground hover:text-foreground after:absolute after:inset-0";

function sumCounts(...values: (number | undefined)[]): number | undefined {
  return values.some((value) => value === undefined)
    ? undefined
    : values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
}

interface QuickLinkProps {
  icon: LucideIcon;
  description: string;
  /** The link; it stretches over the whole entry. */
  children: ReactNode;
}

function QuickLink({ icon: Icon, description, children }: QuickLinkProps) {
  return (
    <div className="hover:bg-secondary relative flex items-start gap-3 p-3 transition-colors rounded-md">
      <span className="bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center border rounded-md">
        <Icon className="size-4" />
      </span>
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="text-sm font-medium">{children}</p>
        <p className="text-muted-foreground text-xs">{description}</p>
      </div>
    </div>
  );
}

/** The signed-in landing page: what is in the library, what is processing or live, and what to do next. */
export function HomePage({ userName }: { userName: string }) {
  const { id: orgId, name: orgName } = useActiveOrg();
  const canManage = useCanManage();
  const actions = useCreateActions();
  const total = useQuery(videoCountQueryOptions(orgId));
  const ready = useQuery(videoCountQueryOptions(orgId, "ready"));
  const queued = useQuery(videoCountQueryOptions(orgId, "queued"));
  const processing = useQuery(videoCountQueryOptions(orgId, "processing"));
  const failed = useQuery(videoCountQueryOptions(orgId, "failed"));
  const live = useQuery({ ...liveStreamsQueryOptions(orgId), retry: false });
  const liveOff = live.error instanceof ApiError && live.error.status === 404;
  const streams = live.data?.liveStreams;
  const liveCount = streams?.filter((stream) => stream.status === "active").length;
  const name = firstName(userName);
  const docsUrl = env.VITE_DOCS_URL;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-muted-foreground text-sm">{orgName}</p>
          <h1 className="text-xl font-semibold tracking-tight">{name ? `Welcome back, ${name}` : "Welcome back"}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => {
              actions.upload("url");
            }}
          >
            <Link2 />
            Import from URL
          </Button>
          <Button
            onClick={() => {
              actions.upload("file");
            }}
          >
            <Upload />
            Upload video
          </Button>
        </div>
      </div>

      <section aria-label="At a glance" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="Videos"
          icon={Clapperboard}
          value={total.isError ? null : total.data}
          hint={ready.data === undefined ? "Counting…" : `${ready.data.toLocaleString("en-US")} ready to play`}
          to={
            <Link to="/videos" aria-label="All videos" className={TILE_LINK}>
              <ArrowRight className="size-3.5" />
            </Link>
          }
        />
        <StatTile
          label="Processing"
          icon={LoaderCircle}
          value={queued.isError || processing.isError ? null : sumCounts(queued.data, processing.data)}
          hint="Queued or transcoding right now"
          to={
            <Link to="/videos" search={{ status: "processing" }} aria-label="Videos processing" className={TILE_LINK}>
              <ArrowRight className="size-3.5" />
            </Link>
          }
        />
        <StatTile
          label="Failed"
          icon={CircleAlert}
          tone="danger"
          value={failed.isError ? null : failed.data}
          hint={failed.data ? "Open one to see why" : "Nothing failed"}
          to={
            <Link to="/videos" search={{ status: "failed" }} aria-label="Failed videos" className={TILE_LINK}>
              <ArrowRight className="size-3.5" />
            </Link>
          }
        />
        <StatTile
          label="Live now"
          icon={Radio}
          value={liveOff || live.isError ? null : liveCount}
          hint={
            liveOff
              ? "Live streaming is off on this server"
              : streams
                ? `${String(streams.length)} live ${streams.length === 1 ? "stream" : "streams"} in all`
                : "Checking…"
          }
          to={
            <Link to="/live/streams" aria-label="Live streams" className={TILE_LINK}>
              <ArrowRight className="size-3.5" />
            </Link>
          }
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-2">
          <RecentVideosCard />
          <Card>
            <CardHeader>
              <CardTitle>Build with the API</CardTitle>
              <CardDescription>Upload, play and search from your own app with an API key and webhooks.</CardDescription>
            </CardHeader>
            <CardContent className="bg-border [&>*]:bg-card grid gap-px border p-0 sm:grid-cols-3 rounded-lg">
              <QuickLink icon={KeyRound} description="Authenticate your servers">
                <Link to="/developers/api-keys" className="after:absolute after:inset-0">
                  API keys
                </Link>
              </QuickLink>
              <QuickLink icon={Webhook} description="Hear when videos are ready">
                <Link to="/developers/webhooks" className="after:absolute after:inset-0">
                  Webhooks
                </Link>
              </QuickLink>
              <QuickLink icon={BookOpen} description="Every endpoint, with examples">
                {docsUrl ? (
                  <a href={docsUrl} target="_blank" rel="noreferrer" className="after:absolute after:inset-0">
                    API reference
                  </a>
                ) : (
                  "API reference"
                )}
              </QuickLink>
            </CardContent>
          </Card>
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <GettingStartedCard
            videos={total.data ?? null}
            canManage={canManage}
            liveOff={liveOff}
            streams={streams?.length ?? null}
          />
          {liveOff ? null : <LiveNowCard streams={streams} pending={live.isPending} />}
        </div>
      </div>
    </div>
  );
}
