import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Plus, Radio } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";

import type { LiveStream, LiveStreamWithKey } from "#app/features/live-streams/api/live-stream-queries";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { useCreateLiveStream } from "#app/features/live-streams/api/live-stream-mutations";
import { liveStreamsQueryOptions } from "#app/features/live-streams/api/live-stream-queries";
import { CreateLiveStreamDialog } from "#app/features/live-streams/components/create-live-stream-dialog";
import { LiveOffState } from "#app/features/live-streams/components/live-off-state";
import { LiveStatusBadge } from "#app/features/live-streams/components/live-status-badge";
import { StreamKeyDialog } from "#app/features/live-streams/components/stream-key-dialog";
import { useActiveOrg } from "#app/features/organizations";
import { ApiError } from "#app/lib/api-error";
import { formatDate } from "#app/lib/format";

const MODE_LABELS = { standard: "Standard", passthrough: "Passthrough" } as const;

function StreamsTable({ streams }: { streams: LiveStream[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Name</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Mode</TableHead>
          <TableHead>Visibility</TableHead>
          <TableHead>Created</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {streams.map((stream) => (
          <TableRow key={stream.id}>
            <TableCell className="font-medium">
              <Link
                to="/live/$liveStreamId"
                params={{ liveStreamId: stream.id }}
                className="underline-offset-4 hover:underline"
              >
                {stream.name}
              </Link>
            </TableCell>
            <TableCell>
              <LiveStatusBadge status={stream.status} />
            </TableCell>
            <TableCell>{MODE_LABELS[stream.mode]}</TableCell>
            <TableCell>
              <Badge variant="outline">{stream.visibility}</Badge>
            </TableCell>
            <TableCell>{formatDate(stream.createdAt)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** The organization's live streams, and the form to create one. */
export function LiveStreamsPage() {
  const { id: orgId } = useActiveOrg();
  const navigate = useNavigate();
  const streams = useQuery(liveStreamsQueryOptions(orgId));
  const create = useCreateLiveStream();
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<LiveStreamWithKey | null>(null);
  const liveOff = streams.error instanceof ApiError && streams.error.status === 404;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Live streams"
        description="Stream from OBS, FFmpeg or any RTMP or SRT encoder; viewers watch through the same player as videos."
        actions={
          liveOff ? null : (
            <Button
              onClick={() => {
                setCreating(true);
              }}
            >
              <Plus />
              Create live stream
            </Button>
          )
        }
      />

      {streams.isPending ? <Skeleton className="h-32 w-full max-w-3xl" /> : null}
      {liveOff ? <LiveOffState /> : null}
      {streams.isError && !liveOff ? (
        <ErrorState
          title="Could not load the live streams"
          error={streams.error}
          onRetry={() => {
            void streams.refetch();
          }}
        />
      ) : null}
      {streams.data?.liveStreams.length === 0 ? (
        <EmptyState
          icon={Radio}
          title="No live streams yet"
          description="Create a live stream to get a server URL and stream key for your encoder."
        />
      ) : null}
      {streams.data && streams.data.liveStreams.length > 0 ? <StreamsTable streams={streams.data.liveStreams} /> : null}

      <CreateLiveStreamDialog
        open={creating}
        onOpenChange={setCreating}
        onCreate={async (body) => {
          setCreated(await create.mutateAsync(body));
        }}
      />
      <StreamKeyDialog
        stream={created}
        title="Your new live stream"
        onClose={() => {
          const id = created?.id;
          setCreated(null);
          if (id) void navigate({ to: "/live/$liveStreamId", params: { liveStreamId: id } });
        }}
      />
    </div>
  );
}
