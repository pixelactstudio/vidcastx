import { useQuery } from "@tanstack/react-query";
import { Download01, Film01, MusicNote01 } from "@untitledui/icons";

import { buttonVariants } from "@vidcastx/ui/components/button";
import { cn } from "@vidcastx/ui/lib/utils";

import type { Column } from "#app/components/data-table";
import type { StaticRendition, VideoDetail } from "#app/features/videos/types";
import { DataTable } from "#app/components/data-table";
import { ListRow } from "#app/components/list-row";
import { Section } from "#app/components/section";
import { StatusBadge } from "#app/components/status-badge";
import { useActiveOrg } from "#app/features/organizations";
import { playbackTokenQueryOptions } from "#app/features/videos/api/video-queries";
import { downloadLabel } from "#app/features/videos/utils/media-settings";
import { formatBytes } from "#app/lib/format";

/** A download's link: a signed video's needs a playback token, as the player does. */
function withToken(url: string, token: string | undefined): string {
  if (!token) return url;
  const link = new URL(url);
  link.searchParams.set("token", token);
  return link.toString();
}

/** The line under a file's name: what it is, or why it is not there. */
function detailOf(rendition: StaticRendition): string {
  if (rendition.status === "failed") return "Turn it off and on again under Settings";
  if (rendition.status === "skipped") {
    return rendition.name === "audio.m4a" ? "The film has no sound" : "The file has no picture";
  }
  const dimensions =
    rendition.width !== null && rendition.height !== null
      ? `${String(rendition.width)}×${String(rendition.height)}`
      : null;
  return [rendition.name, dimensions].filter(Boolean).join(" · ");
}

function sizeOf(rendition: StaticRendition): string {
  return rendition.byteSize === null ? "–" : formatBytes(rendition.byteSize);
}

function KindIcon({ rendition }: { rendition: StaticRendition }) {
  const Icon = rendition.name === "audio.m4a" ? MusicNote01 : Film01;
  return <Icon aria-hidden className="text-muted-foreground size-5 shrink-0" />;
}

function DownloadControl({ rendition, token }: { rendition: StaticRendition; token: string | undefined }) {
  if (rendition.status === "failed") return <StatusBadge status="Failed" />;
  if (rendition.status === "skipped") return <StatusBadge status="Skipped" />;
  if (rendition.status !== "ready" || !rendition.url) return <StatusBadge status="Preparing" />;
  return (
    <a
      href={withToken(rendition.url, token)}
      download
      className={cn(buttonVariants({ variant: "outline", size: "xs" }))}
      aria-label={`Download ${rendition.name}`}
    >
      <Download01 />
      <span className="max-md:sr-only">Download</span>
    </a>
  );
}

/** The files viewers can save from the watch page (MKT-07). */
export function Downloads({ video, canManage }: { video: VideoDetail; canManage: boolean }) {
  const { id: orgId } = useActiveOrg();
  const hasReady = video.staticRenditions.some((rendition) => rendition.status === "ready");
  const token = useQuery(playbackTokenQueryOptions(orgId, video.id, hasReady && video.playbackPolicy === "signed")).data
    ?.token;

  const columns: Column<StaticRendition>[] = [
    {
      key: "file",
      header: "File",
      cell: (rendition) => (
        <span className="flex min-w-0 items-center gap-3">
          <KindIcon rendition={rendition} />
          <span className="flex min-w-0 flex-col">
            <span className="text-foreground font-medium">{downloadLabel(rendition.name)}</span>
            <span className="text-muted-foreground">{detailOf(rendition)}</span>
          </span>
        </span>
      ),
    },
    { key: "size", header: "Size", className: "text-right whitespace-nowrap", cell: sizeOf },
    {
      key: "download",
      header: <span className="sr-only">Download</span>,
      className: "w-36 text-right",
      cell: (rendition) => <DownloadControl rendition={rendition} token={token} />,
    },
  ];

  return (
    <Section title="Downloads" description="Files that viewers can save from the watch page.">
      {video.staticRenditions.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          {canManage ? "None. Choose under Settings which files to offer." : "None."}
        </p>
      ) : (
        <DataTable
          label="Downloads"
          columns={columns}
          rows={video.staticRenditions}
          rowKey={(rendition) => rendition.name}
          phone={(rendition) => (
            <ListRow
              key={rendition.name}
              lead={<KindIcon rendition={rendition} />}
              title={downloadLabel(rendition.name)}
              description={rendition.byteSize === null ? detailOf(rendition) : sizeOf(rendition)}
              end={<DownloadControl rendition={rendition} token={token} />}
            />
          )}
        />
      )}
    </Section>
  );
}
