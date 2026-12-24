import type { Icon } from "@vidcastx/ui/lib/icon";
import type { ReactNode } from "react";
import { useId } from "react";
import { Link } from "@tanstack/react-router";
import { BookOpen01, ChevronRight, Code02, Key01, PlayCircle, Signal01 } from "@untitledui/icons";

import { buttonVariants } from "@vidcastx/ui/components/button";
import { Progress } from "@vidcastx/ui/components/progress";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { cn } from "@vidcastx/ui/lib/utils";

import type { HomeData } from "#app/features/home/api/home-queries";
import { StatusBadge } from "#app/components/status-badge";
import { env } from "#app/env";
import { STATUS_LABELS } from "#app/features/videos";
import { formatTime } from "#app/lib/format";

function SideCard({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className={cn("border-border bg-card flex min-w-0 flex-col gap-4 rounded-xl border p-5", className)}
    >
      <h2 id={id} className="text-base font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

type InProgressVideo = HomeData["inProgress"]["items"][number];

function stateOf(video: InProgressVideo): string {
  if (video.status === "processing") {
    return video.progress === null ? "Processing" : `Processing ${String(video.progress)}%`;
  }
  if (video.status === "queued") return video.queuePosition === 1 ? "Queued, next in line" : "Queued";
  return STATUS_LABELS[video.status];
}

export function InProgressCard({ inProgress }: { inProgress: HomeData["inProgress"] }) {
  const more = inProgress.count - inProgress.items.length;
  return (
    <SideCard title="In progress">
      <ul aria-label="In progress" className="flex flex-col gap-4">
        {inProgress.items.map((video) => (
          <li key={video.id} className="flex flex-col gap-0.5">
            <Link
              to="/videos/$videoId"
              params={{ videoId: video.id }}
              className="truncate text-sm font-medium hover:underline"
            >
              {video.title}
            </Link>
            <span className="text-muted-foreground text-sm tabular-nums">{stateOf(video)}</span>
            {video.status === "processing" && video.progress !== null ? (
              <Progress value={video.progress} aria-label={`Processing progress of ${video.title}`} className="mt-1" />
            ) : null}
          </li>
        ))}
      </ul>
      {more > 0 ? (
        <Link to="/videos" search={{ status: "processing" }} className="text-brand-secondary text-sm font-semibold">
          {more.toLocaleString("en-US")} more
        </Link>
      ) : null}
    </SideCard>
  );
}

export function InProgressSkeleton() {
  return (
    <SideCard title="In progress" className="order-2">
      <div role="status" aria-label="Loading what is in progress" className="flex flex-col gap-4">
        {["w-50", "w-60"].map((width) => (
          <div key={width} className="flex flex-col gap-2.5 py-1.5">
            <Skeleton className={cn("h-2.5", width)} />
            <Skeleton className="h-2.5 w-28" />
          </div>
        ))}
      </div>
    </SideCard>
  );
}

type LiveStreamNow = NonNullable<HomeData["liveNow"]>["items"][number];

/** `Since 11:08 AM · 12 watching`: what is known of a stream that is on. */
function sinceLine(stream: LiveStreamNow, prefix: string): string {
  return [
    stream.startedAt === null ? null : `${prefix} ${formatTime(stream.startedAt)}`,
    stream.viewers ? `${stream.viewers.toLocaleString("en-US")} watching` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

function LiveTile({ large = false }: { large?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "bg-muted text-icon flex aspect-video shrink-0 items-center justify-center",
        large ? "w-32 rounded-md" : "w-18 rounded-sm",
      )}
    >
      <Signal01 className="size-4" />
    </span>
  );
}

export function LiveNowCard({ streams }: { streams: readonly LiveStreamNow[] }) {
  return (
    <SideCard title="Live now">
      <ul aria-label="Live now" className="flex flex-col gap-4">
        {streams.map((stream) => (
          <li key={stream.id} className="relative flex items-center gap-3">
            <LiveTile />
            <div className="flex min-w-0 flex-1 flex-col">
              <Link
                to="/live/$liveStreamId"
                params={{ liveStreamId: stream.id }}
                className="truncate text-sm font-medium after:absolute after:inset-0"
              >
                {stream.name}
              </Link>
              <span className="text-muted-foreground text-sm tabular-nums">{sinceLine(stream, "Since")}</span>
            </div>
            <StatusBadge status="Live" />
          </li>
        ))}
      </ul>
    </SideCard>
  );
}

/** A viewer's live streams lead the page: a bordered row each, with a way to watch. */
export function LiveRows({ streams }: { streams: readonly LiveStreamNow[] }) {
  return (
    <ul aria-label="Live now" className="flex flex-col gap-3">
      {streams.map((stream) => (
        <li key={stream.id} className="border-border flex flex-wrap items-center gap-4 rounded-xl border p-3">
          <LiveTile large />
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-sm font-medium">{stream.name}</span>
            <span className="text-muted-foreground text-sm tabular-nums">{sinceLine(stream, "Live since")}</span>
          </div>
          <StatusBadge status="Live" />
          <Link
            to="/live/$liveStreamId"
            params={{ liveStreamId: stream.id }}
            aria-label={`Watch ${stream.name}`}
            className={buttonVariants({ variant: "outline", className: "max-md:w-full" })}
          >
            <PlayCircle />
            Watch
          </Link>
        </li>
      ))}
    </ul>
  );
}

function ApiLink({ icon: LinkIcon, label, hint }: { icon: Icon; label: ReactNode; hint: string }) {
  return (
    <>
      <LinkIcon aria-hidden className="text-icon size-5 shrink-0" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        {label}
        <span className="text-muted-foreground text-sm">{hint}</span>
      </span>
      <ChevronRight aria-hidden className="text-icon size-4 shrink-0" />
    </>
  );
}

const API_ROW =
  "hover:bg-accent focus-visible:ring-ring -mx-2 -my-1 flex items-center gap-3 rounded-md px-2 py-1 outline-none focus-visible:ring-2";

/** The ways into the API: keys, webhooks and the reference. */
export function ApiLinksCard() {
  const docsUrl = env.VITE_DOCS_URL;
  return (
    <SideCard title="Build with the API">
      <div className="flex flex-col gap-3">
        <Link to="/developers/api-keys" className={API_ROW}>
          <ApiLink
            icon={Key01}
            label={<span className="text-sm font-medium">API keys</span>}
            hint="Authenticate your servers"
          />
        </Link>
        <Link to="/developers/webhooks" className={API_ROW}>
          <ApiLink
            icon={Code02}
            label={<span className="text-sm font-medium">Webhooks</span>}
            hint="Hear when videos are ready"
          />
        </Link>
        {docsUrl ? (
          <a href={docsUrl} target="_blank" rel="noreferrer" className={API_ROW}>
            <ApiLink
              icon={BookOpen01}
              label={<span className="text-sm font-medium">API reference</span>}
              hint="Every endpoint, with examples"
            />
          </a>
        ) : null}
      </div>
    </SideCard>
  );
}
