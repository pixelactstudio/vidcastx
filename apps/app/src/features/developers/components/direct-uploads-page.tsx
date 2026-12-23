import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Lock01, SearchLg, SlashCircle01, UploadCloud01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { DropdownMenuItem } from "@vidcastx/ui/components/dropdown-menu";
import { Pagination } from "@vidcastx/ui/components/pagination";

import type { Column } from "#app/components/data-table";
import type { DirectUpload, DirectUploadStatus } from "#app/features/developers/api/upload-queries";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { DataTable } from "#app/components/data-table";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { ListRow } from "#app/components/list-row";
import { PageHeader } from "#app/components/page-header";
import { SectionHeading } from "#app/components/section";
import { StatusBadge } from "#app/components/status-badge";
import { FilterMenu } from "#app/components/toolbar";
import { useCancelDirectUpload } from "#app/features/developers/api/upload-mutations";
import { DIRECT_UPLOADS_PAGE_SIZE, directUploadsQueryOptions } from "#app/features/developers/api/upload-queries";
import { ApiReferenceLink } from "#app/features/developers/components/api-reference-link";
import { DeveloperColumn } from "#app/features/developers/components/developer-page";
import { RowMenu } from "#app/features/developers/components/row-menu";
import {
  canCancelDirectUpload,
  DIRECT_UPLOAD_STATES,
  DIRECT_UPLOAD_STATUSES,
} from "#app/features/developers/utils/direct-upload";
import { useActiveOrg, useCanEdit } from "#app/features/organizations";
import { ApiError } from "#app/lib/api-error";
import { formatWhen } from "#app/lib/format";
import { useExistingPage } from "#app/lib/use-existing-page";

const STATUS_OPTIONS = DIRECT_UPLOAD_STATUSES.map((value) => ({
  value,
  label: DIRECT_UPLOAD_STATES[value].label,
  description: DIRECT_UPLOAD_STATES[value].description,
}));

/** The video an upload made, while it has one: a cancelled or timed-out upload's draft is gone. */
function videoOf(upload: DirectUpload): string | null {
  return upload.status === "cancelled" || upload.status === "timed_out" ? null : upload.videoId;
}

function VideoLink({ videoId, className }: { videoId: string; className?: string }) {
  return (
    <Link to="/videos/$videoId" params={{ videoId }} className={className}>
      {videoId}
    </Link>
  );
}

interface UploadActions {
  /** Whether this person may cancel an upload: everyone but a viewer. */
  canEdit: boolean;
  now: number;
  onCancel: (upload: DirectUpload) => void;
}

function uploadColumns({ canEdit, now, onCancel }: UploadActions): readonly Column<DirectUpload>[] {
  return [
    {
      key: "upload",
      header: "Upload",
      className: "max-w-0 whitespace-normal",
      cell: (upload) => {
        const videoId = videoOf(upload);
        return (
          <div className="flex min-w-0 flex-col">
            <code className="text-foreground truncate font-mono text-xs">{upload.id}</code>
            {videoId ? (
              <VideoLink
                videoId={videoId}
                className="text-muted-foreground hover:text-foreground truncate font-mono text-xs hover:underline"
              />
            ) : null}
          </div>
        );
      },
    },
    {
      key: "status",
      header: "Status",
      className: "w-32",
      cell: (upload) => <StatusBadge status={DIRECT_UPLOAD_STATES[upload.status].label} quiet />,
    },
    {
      key: "origin",
      header: "Origin",
      className: "w-60 max-w-60 truncate max-xl:hidden",
      cell: (upload) => <span title={upload.corsOrigin}>{upload.corsOrigin}</span>,
    },
    { key: "created", header: "Created", className: "w-36", cell: (upload) => formatWhen(upload.createdAt) },
    { key: "expires", header: "Expires", className: "w-36 max-xl:hidden", cell: (u) => formatWhen(u.expiresAt) },
    {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      className: "w-24 text-right",
      cell: (upload) =>
        canEdit && canCancelDirectUpload(upload, now) ? (
          <Button
            variant="outline"
            size="xs"
            aria-label={`Cancel ${upload.id}`}
            onClick={() => {
              onCancel(upload);
            }}
          >
            Cancel
          </Button>
        ) : null,
    },
  ];
}

function UploadListRow({ upload, canEdit, now, onCancel }: { upload: DirectUpload } & UploadActions) {
  const videoId = videoOf(upload);
  const waiting = upload.status === "waiting";
  const created = `Created ${formatWhen(upload.createdAt)}`;
  return (
    <ListRow
      // The times are longer than a phone's line.
      wrap
      title={
        videoId ? (
          <Link to="/videos/$videoId" params={{ videoId }} className="hover:underline">
            {upload.id}
          </Link>
        ) : (
          upload.id
        )
      }
      description={waiting ? `${created} · Expires ${formatWhen(upload.expiresAt)}` : created}
      end={
        <>
          {upload.status === "completed" ? null : <StatusBadge status={DIRECT_UPLOAD_STATES[upload.status].label} />}
          {canEdit && canCancelDirectUpload(upload, now) ? (
            <RowMenu label={`Actions for ${upload.id}`}>
              <DropdownMenuItem
                variant="destructive"
                onClick={() => {
                  onCancel(upload);
                }}
              >
                <SlashCircle01 />
                Cancel upload
              </DropdownMenuItem>
            </RowMenu>
          ) : null}
        </>
      }
    />
  );
}

interface UploadsPageProps {
  page: number;
  status: DirectUploadStatus | undefined;
  /** Changes the filter or the page, which live in the address. */
  onChange: (next: { page: number; status: DirectUploadStatus | undefined }) => void;
}

/**
 * Developers → Direct uploads (CFGO-14): the browser uploads your servers created with
 * `POST /v1/uploads`, to find one that is stuck and cancel it.
 */
export function DirectUploadsPage({ page, status, onChange }: UploadsPageProps) {
  const { id: orgId } = useActiveOrg();
  const canEdit = useCanEdit();
  const uploads = useQuery(directUploadsQueryOptions(orgId, page, status ?? null));
  useExistingPage({
    page,
    size: DIRECT_UPLOADS_PAGE_SIZE,
    total: uploads.isPlaceholderData ? undefined : uploads.data?.total,
    onPageChange: (last) => {
      onChange({ page: last, status });
    },
  });
  const cancel = useCancelDirectUpload();
  const [cancelling, setCancelling] = useState<DirectUpload | null>(null);
  const [now] = useState(() => Date.now());

  // Folder-limited people cannot see uploads at all: they belong to the whole library.
  if (uploads.error instanceof ApiError && uploads.error.code === "full_library_required") {
    return (
      <DeveloperColumn>
        <PageHeader title="Direct uploads" />
        <EmptyState
          icon={Lock01}
          title="You can only open some folders"
          description="Direct uploads need access to the whole library. Ask an owner or admin of this organization if you need it."
        />
      </DeveloperColumn>
    );
  }

  const total = uploads.data?.total ?? 0;
  const rows = uploads.data?.uploads ?? [];
  const nothing = uploads.data !== undefined && total === 0;
  const actions = { canEdit, now, onCancel: setCancelling };
  const first = (page - 1) * DIRECT_UPLOADS_PAGE_SIZE + 1;

  return (
    <DeveloperColumn>
      <PageHeader
        title="Direct uploads"
        description="Upload URLs your servers created with POST /v1/uploads, so a browser could upload straight to Vidcastx."
        actions={<ApiReferenceLink variant="outline" />}
      />

      {uploads.isLoadingError ? (
        <ErrorState
          title="Could not load the uploads"
          error={uploads.error}
          onRetry={() => {
            void uploads.refetch();
          }}
        />
      ) : nothing && !status ? (
        <EmptyState
          icon={UploadCloud01}
          title="No direct uploads yet"
          description="They appear here once your server creates one."
        />
      ) : (
        <div className="flex flex-col gap-4">
          <SectionHeading
            title="Uploads"
            count={uploads.data?.total}
            actions={
              <FilterMenu
                label="Status"
                anyLabel="All statuses"
                value={status}
                options={STATUS_OPTIONS}
                chosenText={status ? `Status: ${DIRECT_UPLOAD_STATES[status].label}` : undefined}
                onValueChange={(next) => {
                  onChange({ page: 1, status: next });
                }}
              />
            }
          />
          {nothing && status ? (
            <EmptyState
              icon={SearchLg}
              title={`No ${DIRECT_UPLOAD_STATES[status].label.toLowerCase()} uploads`}
              description={DIRECT_UPLOAD_STATES[status].none}
            >
              <Button
                variant="outline"
                onClick={() => {
                  onChange({ page: 1, status: undefined });
                }}
              >
                Clear filters
              </Button>
            </EmptyState>
          ) : (
            <DataTable
              label="Uploads"
              columns={uploadColumns(actions)}
              rows={rows}
              rowKey={(upload) => upload.id}
              loading={uploads.isPending ? 5 : undefined}
              phone={(upload) => <UploadListRow key={upload.id} upload={upload} {...actions} />}
            />
          )}
          {total > DIRECT_UPLOADS_PAGE_SIZE ? (
            <Pagination
              summary={`${first.toLocaleString("en-US")}–${Math.min(total, page * DIRECT_UPLOADS_PAGE_SIZE).toLocaleString("en-US")} of ${total.toLocaleString("en-US")} uploads`}
              onPrevious={
                page > 1
                  ? () => {
                      onChange({ page: page - 1, status });
                    }
                  : undefined
              }
              onNext={
                page * DIRECT_UPLOADS_PAGE_SIZE < total
                  ? () => {
                      onChange({ page: page + 1, status });
                    }
                  : undefined
              }
            />
          ) : null}
        </div>
      )}

      <ConfirmDialog
        open={cancelling !== null}
        onOpenChange={(open) => {
          if (!open) setCancelling(null);
        }}
        title="Cancel this upload?"
        description="The upload URL stops working and its draft video is deleted. This cannot be undone."
        cancelLabel="Keep upload"
        confirmLabel="Cancel upload"
        destructive
        pending={cancel.isPending}
        onConfirm={() => {
          if (!cancelling) return;
          cancel.mutate(cancelling.id, {
            onSuccess: () => {
              setCancelling(null);
            },
          });
        }}
      />
    </DeveloperColumn>
  );
}
