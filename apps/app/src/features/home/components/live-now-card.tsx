import { Link } from "@tanstack/react-router";
import { ArrowRight, Signal01 } from "@untitledui/icons";

import { buttonVariants } from "@vidcastx/ui/components/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { LiveStream } from "#app/features/live-streams";
import { isLiveStatus, LiveStatusBadge } from "#app/features/live-streams";

interface LiveNowCardProps {
  streams: LiveStream[] | undefined;
  pending: boolean;
}

/** Live streams with an open session right now. */
export function LiveNowCard({ streams, pending }: LiveNowCardProps) {
  const live = streams?.filter((stream) => isLiveStatus(stream.status)) ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Live now</CardTitle>
        <CardAction>
          <Link
            to="/live/streams"
            className={buttonVariants({ variant: "ghost", size: "sm", className: "-my-1 -mr-2" })}
          >
            All streams
            <ArrowRight />
          </Link>
        </CardAction>
      </CardHeader>
      <CardContent>
        {pending ? <Skeleton className="h-24 w-full rounded-lg" /> : null}
        {!pending && live.length === 0 ? (
          <p className="text-muted-foreground flex items-center gap-2 text-sm">
            <Signal01 className="text-quaternary size-4" />
            Nobody is live right now.
          </p>
        ) : null}
        {live.length > 0 ? (
          <ul aria-label="Live now" className="flex flex-col gap-3">
            {live.map((stream) => (
              <li key={stream.id} className="group relative flex items-center gap-3">
                <span className="bg-code text-code-foreground flex aspect-video w-24 shrink-0 items-center justify-center rounded-md">
                  <Signal01 aria-hidden className="size-5" />
                </span>
                <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
                  <Link
                    to="/live/$liveStreamId"
                    params={{ liveStreamId: stream.id }}
                    className="max-w-full truncate text-sm font-semibold group-hover:underline after:absolute after:inset-0"
                  >
                    {stream.name}
                  </Link>
                  <span className="flex items-center gap-2">
                    <LiveStatusBadge status={stream.status} />
                    <span className="text-muted-foreground text-xs">
                      {stream.viewers === null ? "—" : stream.viewers.toLocaleString("en-US")} watching
                    </span>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}
