import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Globe, Lock, Plus, Radio, Search } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@vidcastx/ui/components/input-group";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";
import { SegmentedControl } from "@vidcastx/ui/sdk/segmented-control";

import type { LiveStream, LiveStreamWithKey } from "#app/features/live-streams/api/live-stream-queries";
import type { LiveFilter } from "#app/features/live-streams/utils/live-status";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { LocalDate } from "#app/components/local-date";
import { PageHeader } from "#app/components/page-header";
import { useCreateLiveStream } from "#app/features/live-streams/api/live-stream-mutations";
import { liveStreamsQueryOptions } from "#app/features/live-streams/api/live-stream-queries";
import { CreateLiveStreamDialog } from "#app/features/live-streams/components/create-live-stream-dialog";
import { LiveOffState } from "#app/features/live-streams/components/live-off-state";
import { LiveStatusBadge } from "#app/features/live-streams/components/live-status-badge";
import { StreamKeyDialog } from "#app/features/live-streams/components/stream-key-dialog";
import { LIVE_FILTER_LABELS, LIVE_FILTERS, matchesLiveFilter } from "#app/features/live-streams/utils/live-status";
import { useActiveOrg } from "#app/features/organizations";
import { ApiError } from "#app/lib/api-error";

const MODE_LABELS = { standard: "Standard", passthrough: "Passthrough" } as const;

const FILTER_OPTIONS = LIVE_FILTERS.map((value) => ({ value, label: LIVE_FILTER_LABELS[value] }));

function StreamsTable({ streams }: { streams: LiveStream[] }) {
  return (
    <div className="bg-card overflow-hidden rounded-xl border shadow-xs">
      <Table>
        <TableHeader className="bg-muted/40">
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
              <TableCell>
                <span className="flex items-center gap-1.5">
                  {MODE_LABELS[stream.mode]}
                  {stream.latency === "low" ? (
                    <Badge variant="secondary" title="Low-Latency HLS">
                      LL-HLS
                    </Badge>
                  ) : null}
                  {stream.liveCaptions ? (
                    <Badge variant="secondary" title="Live captions">
                      CC
                    </Badge>
                  ) : null}
                  {stream.webrtcPlayback ? (
                    <Badge variant="secondary" title="WebRTC playback">
                      WebRTC
                    </Badge>
                  ) : null}
                </span>
              </TableCell>
              <TableCell>
                <span className="text-muted-foreground inline-flex items-center gap-1.5">
                  {stream.visibility === "public" ? <Globe className="size-3.5" /> : <Lock className="size-3.5" />}
                  {stream.visibility === "public" ? "Public" : "Private"}
                </span>
              </TableCell>
              <TableCell className="text-muted-foreground">
                <LocalDate value={stream.createdAt} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function FilteredStreams({ streams, filter, query }: { streams: LiveStream[]; filter: LiveFilter; query: string }) {
  const needle = query.trim().toLowerCase();
  const shown = streams.filter(
    (stream) => matchesLiveFilter(stream.status, filter) && stream.name.toLowerCase().includes(needle),
  );
  if (shown.length === 0) {
    return (
      <EmptyState icon={Radio} title="No streams match" description="Change the status or the name you filter by." />
    );
  }
  return <StreamsTable streams={shown} />;
}

interface LiveStreamsPageProps {
  /** Open the create dialog right away (the app's "New live stream" action). */
  startCreating?: boolean;
  /** Called once the dialog opened for `startCreating`, so the caller can forget the request. */
  onStartCreating?: () => void;
}

/** The organization's live streams, and the form to create one. */
export function LiveStreamsPage({ startCreating = false, onStartCreating }: LiveStreamsPageProps = {}) {
  const { id: orgId } = useActiveOrg();
  const navigate = useNavigate();
  const streams = useQuery(liveStreamsQueryOptions(orgId));
  const create = useCreateLiveStream();
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<LiveStreamWithKey | null>(null);
  const [filter, setFilter] = useState<LiveFilter>("all");
  const [query, setQuery] = useState("");
  const liveOff = streams.error instanceof ApiError && streams.error.status === 404;

  useEffect(() => {
    if (!startCreating) return;
    setCreating(true);
    onStartCreating?.();
  }, [startCreating, onStartCreating]);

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
      {streams.data && streams.data.liveStreams.length > 0 ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <InputGroup className="h-8 w-full sm:w-64">
              <InputGroupAddon>
                <Search />
              </InputGroupAddon>
              <InputGroupInput
                type="search"
                aria-label="Filter by name"
                placeholder="Filter by name"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                }}
              />
            </InputGroup>
            <SegmentedControl aria-label="Status" value={filter} onValueChange={setFilter} options={FILTER_OPTIONS} />
          </div>
          <FilteredStreams streams={streams.data.liveStreams} filter={filter} query={query} />
        </>
      ) : null}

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
