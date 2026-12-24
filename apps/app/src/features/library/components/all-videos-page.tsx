import { useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Film01, SearchMd, Upload01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Pagination } from "@vidcastx/ui/components/pagination";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { AllVideosFilters } from "#app/features/library/utils/library-view";
import type { UploadSource } from "#app/features/library/validator/library-schema";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { SearchInput, Toolbar } from "#app/components/toolbar";
import { BulkActionBar } from "#app/features/library/components/bulk-action-bar";
import { LibraryTable } from "#app/features/library/components/library-table";
import { UploadDialog } from "#app/features/library/components/upload-dialog";
import { VideoActionsMenu } from "#app/features/library/components/video-actions-menu";
import { FilterRow, FilterSheet } from "#app/features/library/components/video-filters";
import { ViewSwitch } from "#app/features/library/components/view-switch";
import { isNarrowed, NO_FILTERS } from "#app/features/library/utils/active-filters";
import { accessQuery, createdAfterFor, PAGE_SIZES, pageRangeLabel } from "#app/features/library/utils/library-view";
import { useActiveOrg, useCanEdit, useCanManage } from "#app/features/organizations";
import { FailedVideoAction, VideoCard, videoListQueryOptions } from "#app/features/videos";
import { useExistingPage } from "#app/lib/use-existing-page";
import { useIsPhone } from "#app/lib/use-media-query";
import { useSelection } from "#app/lib/use-selection";

interface AllVideosPageProps {
  filters: AllVideosFilters;
  /** `replace`: Back must not lead to where this came from. */
  onFiltersChange: (change: Partial<AllVideosFilters>, options?: { replace: boolean }) => void;
}

const SEARCH_DEBOUNCE_MS = 300;

/** Searches once typing stops; the text itself lives in the URL, so Back brings the earlier search back. */
function VideoSearch({ value, onApply }: { value: string | undefined; onApply: (value: string | undefined) => void }) {
  const [draft, setDraft] = useState(value ?? "");
  const [applied, setApplied] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  if (value !== applied) {
    setApplied(value);
    if ((value ?? "") !== draft.trim()) setDraft(value ?? "");
  }

  return (
    <SearchInput
      label="Search titles"
      placeholder="Search titles"
      className="w-auto max-w-50 min-w-34 flex-1 basis-34 max-md:max-w-none max-md:min-w-0"
      value={draft}
      onValueChange={(next) => {
        setDraft(next);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          onApply(next.trim() || undefined);
        }, SEARCH_DEBOUNCE_MS);
      }}
    />
  );
}

/** Every video in the organization, newest first, a page at a time, with server-side filters. */
export function AllVideosPage({ filters, onFiltersChange }: AllVideosPageProps) {
  const { id: orgId, name: orgName } = useActiveOrg();
  const canManage = useCanManage();
  const canEdit = useCanEdit();
  const [uploading, setUploading] = useState<UploadSource | null>(null);
  const [now] = useState(() => Date.now());
  // An ID is pasted into the same box as a title; only `q` finds a video by it.
  const isId = filters.q?.startsWith("vid_") === true;
  const list = useQuery({
    ...videoListQueryOptions(orgId, {
      page: filters.page,
      limit: filters.limit,
      status: filters.status,
      createdAfter: createdAfterFor(filters.created, now),
      q: isId ? filters.q : undefined,
      title: isId ? undefined : filters.q,
      externalId: filters.externalId,
      review: filters.review,
      type: filters.type,
      tag: filters.tag,
      ...accessQuery(filters.access),
    }),
    placeholderData: keepPreviousData,
  });
  useExistingPage({
    page: filters.page,
    size: filters.limit,
    total: list.isPlaceholderData ? undefined : list.data?.total,
    onPageChange: (page) => {
      onFiltersChange({ page }, { replace: true });
    },
  });
  // A phone lists; it has no switch to the grid.
  const phone = useIsPhone();
  const layout = phone ? "list" : filters.view;
  const videos = list.data?.videos ?? [];
  const total = list.data?.total ?? 0;
  const selection = useSelection(videos.filter((video) => video.canEdit).map((video) => video.id));
  const filtered = filters.q !== undefined || isNarrowed(filters);
  const isEmpty = list.data !== undefined && total === 0 && !filtered;
  const noMatch = list.data !== undefined && total === 0 && filtered;

  const uploadButton = (
    <Button
      onClick={() => {
        setUploading("file");
      }}
    >
      <Upload01 />
      Upload
    </Button>
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="All videos"
        description={phone ? undefined : `Every video of ${orgName}, from all folders, newest first.`}
        actions={canEdit && !isEmpty && !phone ? uploadButton : undefined}
      />

      {isEmpty ? (
        <EmptyState icon={Film01} title="No videos yet" description="Every video you upload is listed here.">
          {canEdit ? (
            <>
              <Button
                variant="outline"
                onClick={() => {
                  setUploading("url");
                }}
              >
                Import from URL
              </Button>
              <Button
                onClick={() => {
                  setUploading("file");
                }}
              >
                Upload
              </Button>
            </>
          ) : null}
        </EmptyState>
      ) : (
        <Toolbar
          end={
            <ViewSwitch
              view={filters.view}
              onViewChange={(view) => {
                onFiltersChange({ view });
              }}
            />
          }
          className="mt-2 -mb-2 flex-nowrap items-start max-md:[&>div:last-child]:hidden"
        >
          {/* The filters wrap among themselves: the view switch keeps the first line's end. */}
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2 max-[1360px]:gap-x-2">
            <VideoSearch
              value={filters.q}
              onApply={(q) => {
                onFiltersChange({ q, page: 1 });
              }}
            />
            <FilterRow filters={filters} onFiltersChange={onFiltersChange} />
            <FilterSheet filters={filters} onFiltersChange={onFiltersChange} total={list.data?.total} />
          </div>
        </Toolbar>
      )}

      {list.isError && !list.data ? (
        <ErrorState
          title="The videos could not be loaded"
          description="The server did not answer. Your videos are safe."
          error={list.error}
          onRetry={() => {
            void list.refetch();
          }}
        />
      ) : null}
      {noMatch ? (
        <EmptyState
          icon={SearchMd}
          title="No videos match these filters"
          description="Change the title or the filters, or clear them."
        >
          <Button
            variant="outline"
            onClick={() => {
              onFiltersChange({ ...NO_FILTERS, q: undefined, page: 1 });
            }}
          >
            Clear filters
          </Button>
        </EmptyState>
      ) : null}

      {layout === "list" && (list.isPending || videos.length > 0) ? (
        <LibraryTable
          label="All videos"
          videos={videos}
          selection={canEdit ? selection : undefined}
          loading={list.isPending ? 8 : undefined}
        />
      ) : null}
      {layout === "grid" && list.isPending ? (
        <div role="status" aria-label="Loading All videos" className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }, (_, index) => (
            <Skeleton key={index} className="aspect-video w-full rounded-md" />
          ))}
        </div>
      ) : null}
      {layout === "grid" && videos.length > 0 ? (
        <div className="grid items-start gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {videos.map((video) => (
            <VideoCard
              key={video.id}
              video={video}
              actions={<VideoActionsMenu video={video} />}
              failedAction={<FailedVideoAction video={video} />}
              selection={
                video.canEdit
                  ? {
                      selected: selection.isSelected(video.id),
                      selecting: selection.count > 0,
                      onSelectedChange: () => {
                        selection.toggle(video.id);
                      },
                    }
                  : undefined
              }
            />
          ))}
        </div>
      ) : null}

      {total > 0 ? (
        <Pagination
          summary={`${pageRangeLabel(filters.page, filters.limit, total)} ${total === 1 ? "video" : "videos"}`}
          pageSize={{
            value: filters.limit,
            options: PAGE_SIZES,
            onChange: (value) => {
              const limit = PAGE_SIZES.find((size) => size === value);
              if (limit) onFiltersChange({ limit, page: 1 });
            },
          }}
          onPrevious={
            filters.page > 1
              ? () => {
                  onFiltersChange({ page: filters.page - 1 });
                }
              : undefined
          }
          onNext={
            filters.page * filters.limit < total
              ? () => {
                  onFiltersChange({ page: filters.page + 1 });
                }
              : undefined
          }
        />
      ) : null}

      <BulkActionBar videos={videos} selection={selection} canManage={canManage} folderId={null} />
      <UploadDialog
        open={uploading !== null}
        onOpenChange={(open) => {
          if (!open) setUploading(null);
        }}
        folderId={null}
        initialSource={uploading ?? "file"}
      />
    </div>
  );
}
