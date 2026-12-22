import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight } from "@untitledui/icons";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";
import { Spinner } from "@vidcastx/ui/components/spinner";

import type { LiveSession, LiveStream } from "#app/features/live-streams/api/live-stream-queries";
import { ErrorState } from "#app/components/error-state";
import {
  liveSessionsQueryOptions,
  SESSIONS_MAX,
  SESSIONS_PAGE,
} from "#app/features/live-streams/api/live-stream-queries";
import { peakViewersLabel, sessionLength } from "#app/features/live-streams/utils/stream-labels";
import { useActiveOrg } from "#app/features/organizations";

/** How many sessions the overview lists; the Sessions tab has them all. */
const SUMMARY_SESSIONS = 4;

const END_REASONS = {
  disconnected: "Encoder left",
  completed: "Ended from the dashboard or API",
  disabled: "Stream disabled",
  deleted: "Stream deleted",
  error: "Failed",
} as const satisfies Record<NonNullable<LiveSession["endReason"]>, string>;

/** How a session ended, with the reason an `error` end gives. */
function EndedAs({ session }: { session: LiveSession }) {
  const label = session.endReason ? END_REASONS[session.endReason] : "Ended";
  if (session.endMessage === null) return label;
  return <span title={session.endMessage}>{`${label}: ${session.endMessage}`}</span>;
}

function dateTime(value: Date | string): string {
  return new Date(value).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
    timeZoneName: "short",
  });
}

function Recording({ session, recordingEnabled }: { session: LiveSession; recordingEnabled: boolean }) {
  if (session.recordingVideoId) {
    return (
      <Link
        to="/videos/$videoId"
        params={{ videoId: session.recordingVideoId }}
        className="underline-offset-4 hover:underline"
      >
        Watch recording
      </Link>
    );
  }
  if (!session.endedAt) return <span className="text-muted-foreground">After the session</span>;
  return <span className="text-muted-foreground">{recordingEnabled ? "Not available yet" : "Not recorded"}</span>;
}

function SessionsTable({ sessions, recordingEnabled }: { sessions: LiveSession[]; recordingEnabled: boolean }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Started</TableHead>
          <TableHead>Length</TableHead>
          <TableHead>Peak viewers</TableHead>
          <TableHead>Ended</TableHead>
          <TableHead>Recording</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {sessions.map((session) => (
          <TableRow key={session.id}>
            <TableCell>{dateTime(session.startedAt)}</TableCell>
            <TableCell>{sessionLength(session)}</TableCell>
            <TableCell className="tabular-nums">{session.peakViewers?.toLocaleString("en-US") ?? "—"}</TableCell>
            <TableCell>{session.endedAt ? <EndedAs session={session} /> : <Badge>Live now</Badge>}</TableCell>
            <TableCell>
              <Recording session={session} recordingEnabled={recordingEnabled} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function SummaryRow({ session }: { session: LiveSession }) {
  const peak = peakViewersLabel(session.peakViewers);
  return (
    <li className="flex items-center justify-between gap-3 border-b py-3 last:border-b-0">
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="text-sm font-medium">
          {session.endedAt
            ? new Date(session.startedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })
            : "Now"}
        </p>
        <p className="text-muted-foreground text-xs">
          {[session.endedAt ? sessionLength(session) : "Still live", peak].filter(Boolean).join(" · ")}
        </p>
      </div>
      {session.recordingVideoId ? (
        <Link
          to="/videos/$videoId"
          params={{ videoId: session.recordingVideoId }}
          className="text-secondary-foreground flex items-center gap-1 text-sm font-semibold hover:underline"
        >
          Recording
          <ArrowUpRight aria-hidden className="size-4" />
        </Link>
      ) : null}
    </li>
  );
}

/** The latest sessions beside the preview. */
export function SessionsSummary({ stream }: { stream: LiveStream }) {
  const { id: orgId } = useActiveOrg();
  const sessions = useQuery(liveSessionsQueryOptions(orgId, stream.id));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Recent sessions</CardTitle>
        <CardDescription>Each session's recording is saved as a video.</CardDescription>
      </CardHeader>
      <CardContent>
        {sessions.isPending ? <Skeleton className="h-24 w-full" /> : null}
        {sessions.isError ? <p className="text-muted-foreground text-sm">Sessions are unavailable right now.</p> : null}
        {sessions.data?.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No sessions yet. Each time the stream goes live, one appears here.
          </p>
        ) : null}
        {sessions.data && sessions.data.length > 0 ? (
          <ul aria-label="Recent sessions">
            {sessions.data.slice(0, SUMMARY_SESSIONS).map((session) => (
              <SummaryRow key={session.id} session={session} />
            ))}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}

/** Each time the stream went live, newest first, with the video its recording became. */
export function SessionsCard({ stream }: { stream: LiveStream }) {
  const { id: orgId } = useActiveOrg();
  const [limit, setLimit] = useState(SESSIONS_PAGE);
  const sessions = useQuery(liveSessionsQueryOptions(orgId, stream.id, limit));
  // A full page means the stream went live more often than what is shown.
  const full = sessions.data?.length === limit;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Sessions</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {sessions.isPending ? <Skeleton className="h-24 w-full" /> : null}
        {sessions.isError ? (
          <ErrorState
            title="Could not load the sessions"
            error={sessions.error}
            onRetry={() => {
              void sessions.refetch();
            }}
          />
        ) : null}
        {sessions.data?.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No sessions yet. Each time the stream goes live, one appears here.
          </p>
        ) : null}
        {sessions.data && sessions.data.length > 0 ? (
          <SessionsTable sessions={sessions.data} recordingEnabled={stream.recordingEnabled} />
        ) : null}
        {full && limit < SESSIONS_MAX ? (
          <Button
            variant="outline"
            size="sm"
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
      </CardContent>
    </Card>
  );
}
