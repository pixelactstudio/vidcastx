import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Plus, SearchLg, Signal01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@vidcastx/ui/components/input-group";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { SegmentedControl } from "@vidcastx/ui/sdk/segmented-control";

import type { LiveStream, LiveStreamWithKey } from "#app/features/live-streams/api/live-stream-queries";
import type { LiveFilter } from "#app/features/live-streams/utils/live-status";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { useCreateLiveStream } from "#app/features/live-streams/api/live-stream-mutations";
import { liveStreamsQueryOptions } from "#app/features/live-streams/api/live-stream-queries";
import { CreateLiveStreamDialog } from "#app/features/live-streams/components/create-live-stream-dialog";
import { LiveNowCards } from "#app/features/live-streams/components/live-now-cards";
import { LiveOffState } from "#app/features/live-streams/components/live-off-state";
import { StreamKeyDialog } from "#app/features/live-streams/components/stream-key-dialog";
import { StreamsTable } from "#app/features/live-streams/components/streams-table";
import {
  isLiveStatus,
  LIVE_FILTER_LABELS,
  LIVE_FILTERS,
  matchesLiveFilter,
} from "#app/features/live-streams/utils/live-status";
import { useActiveOrg } from "#app/features/organizations";
import { ApiError } from "#app/lib/api-error";

function filterOptions(streams: LiveStream[]) {
  return LIVE_FILTERS.map((value) => {
    const count = streams.filter((stream) => matchesLiveFilter(stream.status, value)).length;
    return { value, label: `${LIVE_FILTER_LABELS[value]} · ${String(count)}` };
  });
}

function FilteredStreams({
  streams,
  filter,
  query,
  onClear,
}: {
  streams: LiveStream[];
  filter: LiveFilter;
  query: string;
  onClear: () => void;
}) {
  const needle = query.trim().toLowerCase();
  const shown = streams.filter(
    (stream) => matchesLiveFilter(stream.status, filter) && stream.name.toLowerCase().includes(needle),
  );
  if (shown.length === 0) {
    return (
      <EmptyState icon={Signal01} title="No streams match" description="Change the status or the name you filter by.">
        <Button variant="outline" onClick={onClear}>
          Clear filters
        </Button>
      </EmptyState>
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
  // With no streams yet, the empty state holds the create button.
  const empty = streams.data?.liveStreams.length === 0;

  useEffect(() => {
    if (!startCreating) return;
    setCreating(true);
    onStartCreating?.();
  }, [startCreating, onStartCreating]);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Live streams"
        description="Stream from OBS, FFmpeg or any RTMP or SRT encoder. Viewers watch through the same player as videos."
        actions={
          liveOff || empty ? null : (
            <Button
              onClick={() => {
                setCreating(true);
              }}
            >
              <Plus />
              New live stream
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
      {empty ? (
        <EmptyState
          icon={Signal01}
          title="No live streams yet"
          description="Create a live stream to get a server URL and stream key for your encoder."
        >
          <Button
            onClick={() => {
              setCreating(true);
            }}
          >
            <Plus />
            New live stream
          </Button>
        </EmptyState>
      ) : null}
      {streams.data && streams.data.liveStreams.length > 0 ? (
        <>
          <LiveNowCards streams={streams.data.liveStreams.filter((stream) => isLiveStatus(stream.status))} />
          <div className="flex flex-wrap items-center gap-2">
            <InputGroup className="h-8 w-full sm:w-64">
              <InputGroupAddon>
                <SearchLg />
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
            <SegmentedControl
              aria-label="Status"
              value={filter}
              onValueChange={setFilter}
              options={filterOptions(streams.data.liveStreams)}
            />
          </div>
          <FilteredStreams
            streams={streams.data.liveStreams}
            filter={filter}
            query={query}
            onClear={() => {
              setFilter("all");
              setQuery("");
            }}
          />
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
