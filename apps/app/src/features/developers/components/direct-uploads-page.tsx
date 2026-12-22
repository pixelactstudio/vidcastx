import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, UploadCloud01 } from "@untitledui/icons";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";
import { SegmentedControl } from "@vidcastx/ui/sdk/segmented-control";

import type { DirectUpload, DirectUploadStatus } from "#app/features/developers/api/upload-queries";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { RelativeDate } from "#app/components/relative-date";
import { useCancelDirectUpload } from "#app/features/developers/api/upload-mutations";
import { DIRECT_UPLOADS_PAGE_SIZE, directUploadsQueryOptions } from "#app/features/developers/api/upload-queries";
import { ApiReferenceButton } from "#app/features/developers/components/docs-note";
import {
  canCancelDirectUpload,
  DIRECT_UPLOAD_STATUSES,
  directUploadBadge,
  directUploadLabel,
  isDirectUploadStatus,
} from "#app/features/developers/utils/direct-upload";
import { formatUntil } from "#app/features/developers/utils/until";
import { Pager } from "#app/features/library";
import { useActiveOrg } from "#app/features/organizations";

const STATUS_OPTIONS = [
  { value: "all", label: "All" },
  ...DIRECT_UPLOAD_STATUSES.map((value) => ({ value, label: directUploadLabel(value) })),
] as const;

/** When a waiting URL runs out; "Expired" for one that timed out; a dash once it no longer matters. */
function Expiry({ upload, now }: { upload: DirectUpload; now: number }) {
  if (upload.status === "timed_out") return "Expired";
  if (upload.status !== "waiting") return "—";
  return new Date(upload.expiresAt).getTime() > now ? formatUntil(upload.expiresAt, now) : "Expired";
}

function UploadsTable({ uploads }: { uploads: DirectUpload[] }) {
  const cancel = useCancelDirectUpload();
  const [now] = useState(() => Date.now());
  return (
    <div className="bg-card overflow-hidden rounded-xl border shadow-xs">
      <Table>
        <TableHeader className="bg-muted/40">
          <TableRow>
            <TableHead>Upload ID</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Video</TableHead>
            <TableHead>CORS origin</TableHead>
            <TableHead>Created</TableHead>
            <TableHead>Expires</TableHead>
            <TableHead className="w-0">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {uploads.map((upload) => {
            const badge = directUploadBadge(upload.status);
            return (
              <TableRow key={upload.id}>
                <TableCell className="py-3">
                  <code className="font-mono text-sm font-medium">{upload.id}</code>
                </TableCell>
                <TableCell>
                  <Badge variant={badge.variant}>{badge.label}</Badge>
                </TableCell>
                <TableCell>
                  {upload.videoId && upload.status !== "cancelled" && upload.status !== "timed_out" ? (
                    <Link
                      to="/videos/$videoId"
                      params={{ videoId: upload.videoId }}
                      className="text-brand-secondary inline-flex items-center gap-1 font-mono text-sm hover:underline"
                    >
                      {upload.videoId}
                      <ArrowUpRight className="size-3.5" aria-hidden />
                    </Link>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell className="text-muted-foreground max-w-64 truncate font-mono text-sm">
                  {upload.corsOrigin}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  <RelativeDate value={upload.createdAt} />
                </TableCell>
                <TableCell className="text-muted-foreground">
                  <Expiry upload={upload} now={now} />
                </TableCell>
                <TableCell className="text-right">
                  {canCancelDirectUpload(upload, now) ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={cancel.isPending}
                      onClick={() => {
                        cancel.mutate(upload.id);
                      }}
                    >
                      Cancel
                    </Button>
                  ) : null}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

/**
 * Developers → Direct uploads (CFGO-14): the browser uploads your servers created with
 * `POST /v1/uploads`, to find one that is stuck and cancel it.
 */
export function DirectUploadsPage() {
  const { id: orgId } = useActiveOrg();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<DirectUploadStatus | null>(null);
  const uploads = useQuery(directUploadsQueryOptions(orgId, page, status));
  const total = uploads.data?.total ?? 0;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Direct uploads"
        description="Upload URLs your servers created with POST /v1/uploads, so a browser could upload straight to Vidcastx."
        actions={<ApiReferenceButton />}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          aria-label="Status"
          value={status ?? "all"}
          options={STATUS_OPTIONS}
          className="max-w-full overflow-x-auto"
          onValueChange={(value) => {
            setStatus(isDirectUploadStatus(value) ? value : null);
            setPage(1);
          }}
        />
        <p className="text-muted-foreground text-sm">
          Unused URLs expire after 1 hour unless your server says otherwise
        </p>
      </div>

      {uploads.isPending ? <Skeleton className="h-32 w-full" /> : null}
      {uploads.isError ? (
        <ErrorState
          title="Could not load the uploads"
          error={uploads.error}
          onRetry={() => {
            void uploads.refetch();
          }}
        />
      ) : null}
      {uploads.data?.uploads.length === 0 ? (
        <EmptyState
          icon={UploadCloud01}
          title={status ? `No ${directUploadLabel(status).toLowerCase()} uploads` : "No direct uploads yet"}
          description="They appear here once your server creates one with an API key."
        />
      ) : null}
      {uploads.data && uploads.data.uploads.length > 0 ? <UploadsTable uploads={uploads.data.uploads} /> : null}

      {total > DIRECT_UPLOADS_PAGE_SIZE ? (
        <Pager page={page} limit={DIRECT_UPLOADS_PAGE_SIZE} total={total} onPageChange={setPage} className="px-0" />
      ) : null}
    </div>
  );
}
