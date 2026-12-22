import { Download01 } from "@untitledui/icons";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";

import type { DataExport, ExportOwner } from "#app/features/settings/api/data-exports";
import { useDownloadExport } from "#app/features/settings/api/data-exports";
import { formatBytes, formatDate } from "#app/lib/format";

const STATUS_LABELS: Record<DataExport["status"], string> = {
  queued: "Queued",
  running: "Preparing",
  ready: "Ready",
  failed: "Failed",
};

const STATUS_VARIANTS: Record<DataExport["status"], "secondary" | "outline" | "destructive"> = {
  queued: "outline",
  running: "outline",
  ready: "secondary",
  failed: "destructive",
};

function title(item: DataExport): string {
  if (item.kind === "discovery") return `Videos matching “${item.query ?? ""}”`;
  return item.kind === "account" ? "Your data" : "Whole organization";
}

function details(item: DataExport): string {
  if (item.status === "failed") return item.error ?? "The export failed.";
  if (item.status !== "ready") return `Asked for on ${formatDate(item.createdAt)}`;
  const parts = [formatBytes(item.byteSize ?? 0)];
  if (item.kind !== "account")
    parts.push(`${String(item.videoCount ?? 0)} ${item.videoCount === 1 ? "video" : "videos"}`);
  if (item.expiresAt) parts.push(`until ${formatDate(item.expiresAt)}`);
  return parts.join(" · ");
}

/** The exports of an organization or a person, newest first, each ready one with a download button. */
export function ExportsList({ owner, exports, label }: { owner: ExportOwner; exports: DataExport[]; label: string }) {
  const download = useDownloadExport(owner);
  if (exports.length === 0) return null;
  return (
    <ul aria-label={label} className="divide-y rounded-md border">
      {exports.map((item) => (
        <li key={item.id} className="flex items-center justify-between gap-3 px-3 py-2">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-sm font-medium">
              <span className="truncate">{title(item)}</span>
              <Badge variant={STATUS_VARIANTS[item.status]}>{STATUS_LABELS[item.status]}</Badge>
            </p>
            <p className="text-muted-foreground text-sm">{details(item)}</p>
          </div>
          {item.status === "ready" ? (
            <Button
              variant="outline"
              size="sm"
              disabled={download.isPending}
              onClick={() => {
                download.mutate(item.id);
              }}
            >
              <Download01 />
              Download
            </Button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
