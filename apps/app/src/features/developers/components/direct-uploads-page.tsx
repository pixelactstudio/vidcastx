import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, CloudUpload } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";

import type { DirectUpload, DirectUploadStatus } from "#app/features/developers/api/upload-queries";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { useCancelDirectUpload } from "#app/features/developers/api/upload-mutations";
import { DIRECT_UPLOADS_PAGE_SIZE, directUploadsQueryOptions } from "#app/features/developers/api/upload-queries";
import { DocsNote } from "#app/features/developers/components/docs-note";
import {
  canCancelDirectUpload,
  DIRECT_UPLOAD_STATUSES,
  directUploadLabel,
  isDirectUploadStatus,
  pageCount,
} from "#app/features/developers/utils/direct-upload";
import { useActiveOrg } from "#app/features/organizations";
import { formatDateTime } from "#app/lib/format";
import { useHydrated } from "#app/lib/use-hydrated";

function UploadsTable({ uploads }: { uploads: DirectUpload[] }) {
  const cancel = useCancelDirectUpload();
  const hydrated = useHydrated();
  const zone = hydrated ? undefined : "UTC";
  const now = Date.now();
  return (
    <div className="bg-card overflow-hidden rounded-xl border shadow-xs">
      <Table>
        <TableHeader className="bg-muted/40">
          <TableRow>
            <TableHead>Upload</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="hidden md:table-cell">Origin</TableHead>
            <TableHead className="hidden sm:table-cell">Created</TableHead>
            <TableHead className="hidden sm:table-cell">Expires</TableHead>
            <TableHead className="w-0">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {uploads.map((upload) => (
            <TableRow key={upload.id}>
              <TableCell>
                <div className="flex flex-col gap-0.5">
                  <code className="font-mono text-sm">{upload.id}</code>
                  {upload.videoId && upload.status !== "cancelled" ? (
                    <Link
                      to="/videos/$videoId"
                      params={{ videoId: upload.videoId }}
                      className="text-muted-foreground text-sm underline-offset-2 hover:underline"
                    >
                      {upload.videoId}
                    </Link>
                  ) : null}
                </div>
              </TableCell>
              <TableCell>
                <Badge variant={upload.status === "errored" ? "destructive" : "outline"}>
                  {directUploadLabel(upload.status)}
                </Badge>
              </TableCell>
              <TableCell className="text-muted-foreground hidden max-w-48 truncate md:table-cell">
                {upload.corsOrigin}
              </TableCell>
              <TableCell className="text-muted-foreground hidden sm:table-cell">
                {formatDateTime(upload.createdAt, zone)}
              </TableCell>
              <TableCell className="text-muted-foreground hidden sm:table-cell">
                {formatDateTime(upload.expiresAt, zone)}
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
          ))}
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
  const totalPages = pageCount(total, DIRECT_UPLOADS_PAGE_SIZE);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Direct uploads"
        description="Upload URLs your servers created with POST /v1/uploads, so a browser could upload straight to Vidcastx."
        actions={
          <NativeSelect
            aria-label="Status"
            value={status ?? "all"}
            onChange={(event) => {
              const value = event.target.value;
              setStatus(isDirectUploadStatus(value) ? value : null);
              setPage(1);
            }}
          >
            <NativeSelectOption value="all">All statuses</NativeSelectOption>
            {DIRECT_UPLOAD_STATUSES.map((value) => (
              <NativeSelectOption key={value} value={value}>
                {directUploadLabel(value)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        }
      />
      <DocsNote />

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
          icon={CloudUpload}
          title={status ? `No ${directUploadLabel(status).toLowerCase()} uploads` : "No direct uploads yet"}
          description="They appear here once your server creates one with an API key."
        />
      ) : null}
      {uploads.data && uploads.data.uploads.length > 0 ? <UploadsTable uploads={uploads.data.uploads} /> : null}

      {totalPages > 1 ? (
        <nav aria-label="Pages" className="flex items-center justify-end gap-2">
          <span className="text-muted-foreground text-sm tabular-nums">
            Page {page} of {totalPages}
          </span>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Previous page"
            disabled={page <= 1}
            onClick={() => {
              setPage((current) => current - 1);
            }}
          >
            <ChevronLeft />
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Next page"
            disabled={page >= totalPages}
            onClick={() => {
              setPage((current) => current + 1);
            }}
          >
            <ChevronRight />
          </Button>
        </nav>
      ) : null}
    </div>
  );
}
