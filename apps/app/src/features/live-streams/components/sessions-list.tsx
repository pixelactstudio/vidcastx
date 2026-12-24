import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Play, Signal01 } from "@untitledui/icons";

import { Button, buttonVariants } from "@vidcastx/ui/components/button";
import { Spinner } from "@vidcastx/ui/components/spinner";
import { cn } from "@vidcastx/ui/lib/utils";

import type { Column } from "#app/components/data-table";
import type { LiveSession, LiveStream } from "#app/features/live-streams/api/live-stream-queries";
import { DataTable } from "#app/components/data-table";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { ListRow } from "#app/components/list-row";
import {
  liveSessionsQueryOptions,
  SESSIONS_MAX,
  SESSIONS_PAGE,
} from "#app/features/live-streams/api/live-stream-queries";
import { sessionSeconds, sessionStart } from "#app/features/live-streams/utils/stream-labels";
import { useActiveOrg } from "#app/features/organizations";
import { formatDuration } from "#app/lib/format";

const END_REASONS = {
  disconnected: "Encoder left",
  completed: "Ended by a person",
  disabled: "Stream disabled",
  deleted: "Stream deleted",
  error: "Failed",
} as const satisfies Record<NonNullable<LiveSession["endReason"]>, string>;

/** How a session ended, in a word; an open one says what the stream is doing. */
function endedAs(session: LiveSession, stream: LiveStream): string {
  if (!session.endedAt) return stream.status === "connected" ? "Connecting" : "Live now";
  return session.endReason ? END_REASONS[session.endReason] : "Ended";
}

function Recording({ session }: { session: LiveSession }) {
  if (session.recordingStatus === "ready" && session.recordingVideoId) {
    return (
      <Link
        to="/videos/$videoId"
        params={{ videoId: session.recordingVideoId }}
        className={cn(buttonVariants({ variant: "outline", size: "xs", className: "pointer-coarse:h-11" }))}
      >
        <Play />
        Watch
      </Link>
    );
  }
  const text = () => {
    if (!session.endedAt) return "After the session";
    return session.recordingStatus === "pending" ? "Not available yet" : "No recording";
  };
  return <span className="text-muted-foreground">{text()}</span>;
}

function columns(sessions: readonly LiveSession[], stream: LiveStream, now: number): Column<LiveSession>[] {
  const peaks: Column<LiveSession>[] = sessions.some((session) => session.peakViewers !== null)
    ? [
        {
          key: "peak",
          header: "Peak viewers",
          className: "max-xl:hidden",
          cell: (session) => session.peakViewers?.toLocaleString("en-US") ?? "—",
        },
      ]
    : [];
  return [
    {
      key: "started",
      header: "Started",
      cell: (session) => <span className="text-foreground font-medium">{sessionStart(session.startedAt, now)}</span>,
    },
    { key: "length", header: "Length", cell: (session) => formatDuration(sessionSeconds(session, now)) },
    ...peaks,
    {
      key: "ended",
      header: "Ended",
      className: "w-full",
      cell: (session) =>
        session.endMessage === null ? (
          endedAs(session, stream)
        ) : (
          <span className="flex flex-col whitespace-normal">
            <span className="text-foreground font-medium">{endedAs(session, stream)}</span>
            {session.endMessage}
          </span>
        ),
    },
    {
      key: "recording",
      header: "Recording",
      className: "text-right",
      cell: (session) => <Recording session={session} />,
    },
  ];
}

/** Each time the stream went live, newest first, with the video its recording became. */
export function SessionsList({ stream, now }: { stream: LiveStream; now: number }) {
  const { id: orgId } = useActiveOrg();
  const [limit, setLimit] = useState(SESSIONS_PAGE);
  const sessions = useQuery(liveSessionsQueryOptions(orgId, stream.id, limit));
  // A full page means the stream went live more often than what is shown.
  const full = sessions.data?.length === limit;

  if (sessions.isLoadingError) {
    return (
      <ErrorState
        title="Could not load the sessions"
        error={sessions.error}
        description="The server did not answer. The stream itself is not affected."
        onRetry={() => {
          void sessions.refetch();
        }}
      />
    );
  }
  if (sessions.data?.length === 0) {
    return (
      <EmptyState
        icon={Signal01}
        title="No sessions yet"
        description="Each time the stream goes live, one appears here."
      />
    );
  }
  const rows = sessions.data ?? [];
  return (
    <div className="flex flex-col gap-3">
      <DataTable
        label="Sessions"
        columns={columns(rows, stream, now)}
        rows={rows}
        rowKey={(session) => session.id}
        loading={sessions.isPending ? 3 : undefined}
        phone={(session) => (
          <ListRow
            key={session.id}
            title={sessionStart(session.startedAt, now)}
            description={`${formatDuration(sessionSeconds(session, now))} · ${endedAs(session, stream)}`}
            end={session.endedAt ? <Recording session={session} /> : null}
          />
        )}
      />
      {full && limit < SESSIONS_MAX ? (
        <Button
          variant="outline"
          className="self-center"
          disabled={sessions.isFetching}
          onClick={() => {
            setLimit(SESSIONS_MAX);
          }}
        >
          {sessions.isFetching ? <Spinner /> : null}
          Show older sessions
        </Button>
      ) : null}
      {full && limit >= SESSIONS_MAX ? (
        <p className="text-muted-foreground text-center text-sm">Showing the latest {SESSIONS_MAX} sessions.</p>
      ) : null}
    </div>
  );
}
