import { Link, useNavigate } from "@tanstack/react-router";
import { Copy01, DotsVertical, LinkExternal01, Link01, Settings01, Signal01 } from "@untitledui/icons";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";

import type { Column } from "#app/components/data-table";
import type { LiveStream } from "#app/features/live-streams/api/live-stream-queries";
import { DataTable } from "#app/components/data-table";
import { ListRow } from "#app/components/list-row";
import { LocalDate } from "#app/components/local-date";
import { LiveStatusBadge } from "#app/features/live-streams/components/live-status-badge";
import { LIVE_STATUS_LABELS } from "#app/features/live-streams/utils/live-status";
import { modeLabel, visibilityLabel } from "#app/features/live-streams/utils/stream-labels";
import { useCopy } from "#app/lib/use-copy";

function ModeCell({ stream }: { stream: LiveStream }) {
  return (
    <span className="flex items-center gap-2">
      {modeLabel(stream.mode)}
      {stream.latency === "low" ? <Badge variant="outline">LL-HLS</Badge> : null}
      {stream.webrtcPlayback ? <Badge variant="outline">WebRTC</Badge> : null}
      {stream.liveCaptions ? (
        <Badge variant="outline" title="Live captions">
          CC
        </Badge>
      ) : null}
    </span>
  );
}

const COLUMNS: Column<LiveStream>[] = [
  {
    key: "name",
    header: "Name",
    className: "w-full max-w-0",
    cell: (stream) => (
      <Link
        to="/live/$liveStreamId"
        params={{ liveStreamId: stream.id }}
        className="text-foreground focus-visible:ring-ring block truncate rounded-xs font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2"
      >
        {stream.name}
      </Link>
    ),
  },
  {
    key: "status",
    header: "Status",
    className: "xl:w-41 xl:min-w-41",
    cell: (stream) => <LiveStatusBadge status={stream.status} quiet />,
  },
  { key: "mode", header: "Mode", className: "xl:w-64 xl:min-w-64", cell: (stream) => <ModeCell stream={stream} /> },
  {
    key: "visibility",
    header: "Visibility",
    className: "xl:w-30 xl:min-w-30",
    cell: (stream) => visibilityLabel(stream.visibility),
  },
  {
    key: "created",
    header: "Created",
    className: "xl:w-36 xl:min-w-36",
    cell: (stream) => <LocalDate value={stream.createdAt} />,
  },
];

/** Only while a stream is being watched: the column would be empty otherwise. */
const WATCHING: Column<LiveStream> = {
  key: "watching",
  header: "Watching",
  className: "xl:w-30 xl:min-w-30",
  cell: (stream) => (stream.viewers === null ? "—" : stream.viewers.toLocaleString("en-US")),
};

function RowMenu({ stream }: { stream: LiveStream }) {
  const { copy } = useCopy();
  const navigate = useNavigate();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${stream.name}`} />}>
        <DotsVertical />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          onClick={() => {
            void navigate({ to: "/live/$liveStreamId", params: { liveStreamId: stream.id } });
          }}
        >
          <Settings01 />
          Open
        </DropdownMenuItem>
        <DropdownMenuItem render={<a href={`/v/${stream.playbackId}`} target="_blank" rel="noreferrer" />}>
          <LinkExternal01 />
          Open the watch page
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => {
            void copy(`${window.location.origin}/v/${stream.playbackId}`);
          }}
        >
          <Link01 />
          Copy link
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => {
            void copy(stream.id);
          }}
        >
          <Copy01 />
          Copy stream ID
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function PhoneRow({ stream }: { stream: LiveStream }) {
  const live = stream.status === "active";
  const facts = [
    live ? null : LIVE_STATUS_LABELS[stream.status],
    modeLabel(stream.mode),
    visibilityLabel(stream.visibility),
    stream.viewers === null ? null : `${stream.viewers.toLocaleString("en-US")} watching`,
  ];
  return (
    <ListRow
      lead={<Signal01 aria-hidden className="text-icon size-5 shrink-0" />}
      title={
        <Link to="/live/$liveStreamId" params={{ liveStreamId: stream.id }}>
          {stream.name}
        </Link>
      }
      description={facts.filter(Boolean).join(" · ")}
      end={
        <>
          {live ? <LiveStatusBadge status={stream.status} /> : null}
          <RowMenu stream={stream} />
        </>
      }
    />
  );
}

/** The streams in the order the API gives them: a table, and a list on a phone. */
export function StreamsTable({ streams, loading }: { streams: LiveStream[]; loading?: number }) {
  const watched = streams.some((stream) => stream.viewers !== null);
  return (
    <DataTable
      label="Live streams"
      columns={watched ? [...COLUMNS, WATCHING] : COLUMNS}
      rows={streams}
      rowKey={(stream) => stream.id}
      loading={loading}
      phone={(stream) => <PhoneRow key={stream.id} stream={stream} />}
    />
  );
}
