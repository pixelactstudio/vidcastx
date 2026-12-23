import { DotsVertical } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";

import type { Column } from "#app/components/data-table";
import type { DiscoveryMatch } from "#app/features/settings/api/retention";
import { DataTable } from "#app/components/data-table";
import { ListRow } from "#app/components/list-row";
import { StatusBadge } from "#app/components/status-badge";
import { Thumbnail } from "#app/components/thumbnail";
import { formatDate } from "#app/lib/format";

function foundIn(match: DiscoveryMatch): string {
  if (match.inMetadata && match.inTranscript) return "Title and transcript";
  return match.inTranscript ? "Transcript" : "Title or description";
}

function phoneLine(match: DiscoveryMatch): string {
  const parts = [match.held ? "On hold" : null, match.deletedAt ? "In the trash" : null, foundIn(match)];
  return parts.filter(Boolean).join(" · ");
}

function columns(onHold: (match: DiscoveryMatch) => void): Column<DiscoveryMatch>[] {
  return [
    {
      key: "video",
      header: "Video",
      cell: (match) => (
        <div className="flex items-center gap-3 whitespace-normal">
          <Thumbnail url={match.thumbnailUrl} />
          <div className="flex flex-col">
            <span className="text-foreground font-medium">{match.title}</span>
            {match.deletedAt ? <span className="text-muted-foreground">In the trash</span> : null}
          </div>
        </div>
      ),
    },
    { key: "found", header: "Found in", cell: foundIn },
    { key: "uploaded", header: "Uploaded", cell: (match) => formatDate(match.createdAt) },
    {
      key: "hold",
      header: <span className="sr-only">Hold</span>,
      className: "text-right",
      cell: (match) =>
        match.held ? (
          <StatusBadge status="On hold" />
        ) : (
          <Button
            variant="outline"
            size="xs"
            aria-label={`Hold ${match.title}`}
            onClick={() => {
              onHold(match);
            }}
          >
            Hold
          </Button>
        ),
    },
  ];
}

/** The videos a search found, each with a way to hold it. */
export function DiscoveryMatches({
  matches,
  onHold,
}: {
  matches: readonly DiscoveryMatch[];
  onHold: (match: DiscoveryMatch) => void;
}) {
  return (
    <DataTable
      label="Matches"
      columns={columns(onHold)}
      rows={matches}
      rowKey={(match) => match.id}
      phone={(match) => (
        <ListRow
          key={match.id}
          lead={<Thumbnail url={match.thumbnailUrl} />}
          title={match.title}
          description={phoneLine(match)}
          end={
            match.held ? null : (
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label={`Actions for ${match.title}`}
                  render={<Button variant="ghost" size="icon-sm" />}
                >
                  <DotsVertical />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    onClick={() => {
                      onHold(match);
                    }}
                  >
                    Hold
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )
          }
        />
      )}
    />
  );
}
