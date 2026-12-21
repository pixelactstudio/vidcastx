import { Link } from "@tanstack/react-router";
import { ArrowRight, Radio } from "lucide-react";

import { buttonVariants } from "@vidcastx/ui/components/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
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
        <CardDescription>Streams with an encoder connected.</CardDescription>
        <CardAction>
          <Link
            to="/live/streams"
            aria-label="All live streams"
            className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
          >
            <ArrowRight />
          </Link>
        </CardAction>
      </CardHeader>
      <CardContent>
        {pending ? <Skeleton className="h-10 w-full" /> : null}
        {!pending && live.length === 0 ? (
          <p className="text-muted-foreground flex items-center gap-2 text-sm">
            <Radio className="size-3.5" />
            Nobody is live right now.
          </p>
        ) : null}
        {live.length > 0 ? (
          <ul aria-label="Live now" className="flex flex-col divide-y border rounded-lg">
            {live.map((stream) => (
              <li key={stream.id}>
                <Link
                  to="/live/$liveStreamId"
                  params={{ liveStreamId: stream.id }}
                  className="hover:bg-secondary flex items-center gap-3 px-3 py-2.5 rounded-md"
                >
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{stream.name}</span>
                  <LiveStatusBadge status={stream.status} />
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}
