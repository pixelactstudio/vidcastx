import { useEffect, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Lock01, Plus, Signal01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { LoadMore } from "@vidcastx/ui/components/pagination";
import { SegmentedControl } from "@vidcastx/ui/sdk/segmented-control";

import type { LiveStreamWithKey } from "#app/features/live-streams/api/live-stream-queries";
import type { LiveFilter } from "#app/features/live-streams/utils/live-status";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { SearchInput, Toolbar } from "#app/components/toolbar";
import { useCreateLiveStream } from "#app/features/live-streams/api/live-stream-mutations";
import { liveStreamListQueryOptions } from "#app/features/live-streams/api/live-stream-queries";
import { CreateLiveStreamDialog } from "#app/features/live-streams/components/create-live-stream-dialog";
import { LiveOffState } from "#app/features/live-streams/components/live-off-state";
import { StreamKeyDialog } from "#app/features/live-streams/components/stream-key-dialog";
import { StreamsTable } from "#app/features/live-streams/components/streams-table";
import { LIVE_FILTER_LABELS, LIVE_FILTERS, liveFilterQuery } from "#app/features/live-streams/utils/live-status";
import { useActiveOrg, useCanEdit } from "#app/features/organizations";
import { ApiError } from "#app/lib/api-error";
import { useDebouncedValue } from "#app/lib/use-debounced-value";

const FILTER_OPTIONS = LIVE_FILTERS.map((value) => ({ value, label: LIVE_FILTER_LABELS[value] }));

/** The filters and the streams they leave: a page at a time, in the order the API keeps (live first). */
function useStreamList(orgId: string) {
  const [filter, setFilter] = useState<LiveFilter>("all");
  const [query, setQuery] = useState("");
  const name = useDebouncedValue(query.trim(), 300);
  const streams = useInfiniteQuery(
    liveStreamListQueryOptions(orgId, { sort: "state", ...liveFilterQuery(filter), ...(name ? { q: name } : {}) }),
  );
  const clear = () => {
    setFilter("all");
    setQuery("");
  };
  return { streams, filter, setFilter, query, setQuery, filtered: filter !== "all" || name !== "", clear };
}

function CreateButton({ onClick }: { onClick: () => void }) {
  return (
    <Button onClick={onClick}>
      <Plus />
      Create live stream
    </Button>
  );
}

const DESCRIPTION = (
  <span className="max-md:hidden">
    Stream from OBS, FFmpeg or any RTMP or SRT encoder. Viewers watch through the same player as videos.
  </span>
);

interface LiveStreamsPageProps {
  /** Open the create dialog right away (the app's "New live stream" action). */
  startCreating?: boolean;
  /** Called once the dialog opened for `startCreating`, so the caller can forget the request. */
  onStartCreating?: () => void;
}

function Streams({ startCreating = false, onStartCreating }: LiveStreamsPageProps) {
  const { id: orgId } = useActiveOrg();
  const canEdit = useCanEdit();
  const navigate = useNavigate();
  const list = useStreamList(orgId);
  const { streams } = list;
  const create = useCreateLiveStream();
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<LiveStreamWithKey | null>(null);

  const rows = streams.data?.pages.flatMap((page) => page.liveStreams) ?? [];
  const off = streams.error instanceof ApiError && streams.error.status === 404;
  // While another filter loads, the rows of the last one stand in: neither empty state may show then.
  const nothing = streams.data !== undefined && !streams.isPlaceholderData && rows.length === 0;
  // With no streams at all the empty state holds the create button, and there is nothing to filter.
  const empty = nothing && !list.filtered;

  useEffect(() => {
    if (!startCreating) return;
    setCreating(canEdit);
    onStartCreating?.();
  }, [startCreating, onStartCreating, canEdit]);

  const openCreate = () => {
    setCreating(true);
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Live streams"
        description={DESCRIPTION}
        actions={canEdit && !off && !empty ? <CreateButton onClick={openCreate} /> : null}
      />

      {off ? <LiveOffState /> : null}
      {streams.isLoadingError && !off ? (
        <ErrorState
          title="Could not load the live streams"
          error={streams.error}
          description="The server did not answer. Streams that are live go on."
          onRetry={() => {
            void streams.refetch();
          }}
        />
      ) : null}
      {empty ? (
        <EmptyState
          icon={Signal01}
          title="No live streams yet"
          description="Create one to get a server address and a stream key for your encoder."
        >
          {canEdit ? <CreateButton onClick={openCreate} /> : null}
        </EmptyState>
      ) : null}
      {streams.isLoadingError || off || empty ? null : (
        <>
          <Toolbar>
            <SearchInput
              label="Filter by name"
              placeholder="Filter by name"
              value={list.query}
              onValueChange={list.setQuery}
            />
            <SegmentedControl
              aria-label="Status"
              value={list.filter}
              onValueChange={list.setFilter}
              options={FILTER_OPTIONS}
            />
          </Toolbar>
          {nothing ? (
            <EmptyState
              icon={Signal01}
              title="No streams match"
              description="Change the status or the name you filter by."
            >
              <Button variant="outline" onClick={list.clear}>
                Clear filters
              </Button>
            </EmptyState>
          ) : (
            <StreamsTable streams={rows} loading={streams.isPending ? 3 : undefined} />
          )}
          {streams.hasNextPage ? (
            <LoadMore
              summary={`${String(rows.length)} streams`}
              pending={streams.isFetchingNextPage}
              onLoadMore={() => {
                void streams.fetchNextPage();
              }}
            />
          ) : null}
        </>
      )}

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

/** The organization's live streams, and the form to create one. */
export function LiveStreamsPage(props: LiveStreamsPageProps = {}) {
  const { folderLimited } = useActiveOrg();
  if (!folderLimited) return <Streams {...props} />;
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Live streams" description={DESCRIPTION} />
      <EmptyState
        icon={Lock01}
        title="You can see some folders only"
        description="Live streams need access to the whole library. Ask an owner or admin of this organization."
      />
    </div>
  );
}
