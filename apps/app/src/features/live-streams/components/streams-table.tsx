import { Link } from "@tanstack/react-router";
import { Copy01, DotsHorizontal, LinkExternal01, Settings01, Signal01 } from "@untitledui/icons";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";

import type { LiveStream } from "#app/features/live-streams/api/live-stream-queries";
import { RelativeDate } from "#app/components/relative-date";
import { LiveStatusBadge } from "#app/features/live-streams/components/live-status-badge";
import { isLiveStatus } from "#app/features/live-streams/utils/live-status";
import {
  deliveryLabel,
  sessionLength,
  viewerCount,
  visibilityLabel,
} from "#app/features/live-streams/utils/stream-labels";
import { useCopy } from "#app/lib/use-copy";

function LastSession({ stream }: { stream: LiveStream }) {
  const last = stream.lastSession;
  if (isLiveStatus(stream.status)) return "Live now";
  if (!last) return "Never";
  return (
    <>
      <RelativeDate value={last.startedAt} /> · {sessionLength(last)}
    </>
  );
}

function RowMenu({ stream }: { stream: LiveStream }) {
  const { copy } = useCopy();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${stream.name}`} />}>
        <DotsHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem render={<Link to="/live/$liveStreamId" params={{ liveStreamId: stream.id }} />}>
          <Settings01 />
          Open
        </DropdownMenuItem>
        <DropdownMenuItem render={<a href={`/v/${stream.playbackId}`} target="_blank" rel="noreferrer" />}>
          <LinkExternal01 />
          Watch page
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

export function StreamsTable({ streams }: { streams: LiveStream[] }) {
  return (
    <div className="bg-card overflow-x-auto rounded-xl border shadow-xs">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Stream</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Delivery</TableHead>
            <TableHead>Viewers</TableHead>
            <TableHead>Last session</TableHead>
            <TableHead>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {streams.map((stream) => (
            <TableRow key={stream.id}>
              <TableCell>
                <span className="flex items-center gap-3">
                  <span className="bg-muted text-quaternary flex aspect-video w-20 shrink-0 items-center justify-center rounded-md">
                    <Signal01 aria-hidden className="size-4" />
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <Link
                      to="/live/$liveStreamId"
                      params={{ liveStreamId: stream.id }}
                      className="truncate font-medium underline-offset-4 hover:underline"
                    >
                      {stream.name}
                    </Link>
                    <span className="text-muted-foreground text-xs">
                      <code className="font-mono">{stream.id}</code> · {visibilityLabel(stream.visibility)}
                    </span>
                  </span>
                </span>
              </TableCell>
              <TableCell>
                <LiveStatusBadge status={stream.status} />
              </TableCell>
              <TableCell>
                <span className="flex items-center gap-1.5">
                  {deliveryLabel(stream)}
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
              <TableCell className="tabular-nums">{viewerCount(stream.viewers)}</TableCell>
              <TableCell className="text-muted-foreground">
                <LastSession stream={stream} />
              </TableCell>
              <TableCell className="text-right">
                <RowMenu stream={stream} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
