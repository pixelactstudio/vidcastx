import { useQuery } from "@tanstack/react-query";
import { Download01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";

import type { Column } from "#app/components/data-table";
import type { DataExport } from "#app/features/settings/api/data-exports";
import { DataTable } from "#app/components/data-table";
import { EmptyState } from "#app/components/empty-state";
import { ListRow } from "#app/components/list-row";
import { StatusBadge } from "#app/components/status-badge";
import { organizationExportsQueryOptions, useDownloadExport } from "#app/features/settings/api/data-exports";
import { ExportButton } from "#app/features/settings/components/data/export-button";
import { LoadError } from "#app/features/settings/components/shared/load-error";
import { formatBytes, formatDate, formatShortDate } from "#app/lib/format";

const STATUS = { queued: "Queued", running: "Preparing", ready: "Ready", failed: "Failed" } as const;

function title(item: DataExport): string {
  return item.kind === "discovery" ? `Videos matching “${item.query ?? ""}”` : "Whole organization";
}

function secondLine(item: DataExport): string {
  if (item.status === "failed") return item.error ?? "The export could not be written. Ask for it again.";
  return `Asked for on ${formatDate(item.createdAt)}`;
}

/** The row on a phone: what is in the file and how long it stays. */
function phoneLine(item: DataExport): string {
  if (item.status === "failed") return item.error ?? "Ask for it again.";
  if (item.status !== "ready") return secondLine(item);
  const videos = item.videoCount ?? 0;
  const parts = [
    formatBytes(item.byteSize ?? 0),
    `${videos.toLocaleString("en-US")} ${videos === 1 ? "video" : "videos"}`,
  ];
  if (item.expiresAt) parts.push(`until ${formatShortDate(item.expiresAt)}`);
  return parts.join(" · ");
}

function Download({ orgId, item }: { orgId: string; item: DataExport }) {
  const download = useDownloadExport({ scope: "organization", orgId });
  return (
    <Button
      variant="outline"
      size="xs"
      disabled={download.isPending}
      aria-label={`Download ${title(item)}`}
      onClick={() => {
        download.mutate(item.id);
      }}
    >
      <Download01 className="md:hidden" />
      <span className="max-md:sr-only">Download</span>
    </Button>
  );
}

function columns(orgId: string): Column<DataExport>[] {
  return [
    {
      key: "export",
      header: "Export",
      cell: (item) => (
        <div className="flex flex-col whitespace-normal">
          <span className="text-foreground font-medium">{title(item)}</span>
          <span className="text-muted-foreground">{secondLine(item)}</span>
        </div>
      ),
    },
    { key: "status", header: "Status", cell: (item) => <StatusBadge quiet status={STATUS[item.status]} /> },
    {
      key: "videos",
      header: "Videos",
      className: "text-right max-lg:hidden",
      cell: (item) => (item.status === "ready" ? (item.videoCount ?? 0).toLocaleString("en-US") : null),
    },
    {
      key: "size",
      header: "Size",
      className: "text-right",
      cell: (item) => (item.status === "ready" ? formatBytes(item.byteSize ?? 0) : null),
    },
    {
      key: "until",
      header: "Available until",
      cell: (item) => (item.status === "ready" && item.expiresAt ? formatDate(item.expiresAt) : null),
    },
    {
      key: "download",
      header: <span className="sr-only">Download</span>,
      className: "text-right",
      cell: (item) => (item.status === "ready" ? <Download orgId={orgId} item={item} /> : null),
    },
  ];
}

/** Everything the organization holds, as files to download (DATA-08). */
export function ExportsTab({ orgId }: { orgId: string }) {
  const exports = useQuery(organizationExportsQueryOptions(orgId));

  if (exports.isLoadingError) {
    return (
      <LoadError
        title="The exports could not be loaded"
        error={exports.error}
        onRetry={() => {
          void exports.refetch();
        }}
      />
    );
  }
  if (exports.data?.length === 0) {
    return (
      <EmptyState
        icon={Download01}
        title="No exports yet"
        description="One JSON file with members, folders, videos and more. We email you when it is ready."
      >
        <ExportButton orgId={orgId} />
      </EmptyState>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <p className="text-muted-foreground max-w-182 text-sm">
        <span className="max-md:hidden">
          An export is one JSON file: members, folders, videos with their transcripts, captions, chapters and summaries,
          live streams, webhooks and API keys. Secrets are left out, and the original videos are links.
        </span>
        <span className="md:hidden">One JSON file with everything except secrets.</span> We email you when it is ready.
        The file and its links last 7 days.
      </p>
      <DataTable
        label="Exports"
        columns={columns(orgId)}
        rows={exports.data ?? []}
        rowKey={(item) => item.id}
        loading={exports.isPending ? 3 : undefined}
        phone={(item) => (
          <ListRow
            key={item.id}
            wrap
            title={title(item)}
            description={phoneLine(item)}
            end={
              item.status === "ready" ? (
                <Download orgId={orgId} item={item} />
              ) : (
                <StatusBadge status={STATUS[item.status]} />
              )
            }
          />
        )}
      />
    </div>
  );
}
