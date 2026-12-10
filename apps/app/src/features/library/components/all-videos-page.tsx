import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Clapperboard, LayoutGrid, List, Search, Upload } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@vidcastx/ui/components/input-group";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { SegmentedControl } from "@vidcastx/ui/sdk/segmented-control";

import type {
  AccessFilter,
  AllVideosFilters,
  CreatedRange,
  PageSize,
} from "#app/features/library/utils/library-view";
import type { VideoStatus } from "#app/features/videos";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { BulkActionBar } from "#app/features/library/components/bulk-action-bar";
import { LibraryTable } from "#app/features/library/components/library-table";
import { UploadDialog } from "#app/features/library/components/upload-dialog";
import { VideoActionsMenu } from "#app/features/library/components/video-actions-menu";
import { useSelection } from "#app/features/library/hooks/use-selection";
import {
  ACCESS_FILTER_LABELS,
  ACCESS_FILTERS,
  accessQuery,
  CREATED_RANGE_LABELS,
  CREATED_RANGES,
  createdAfterFor,
  PAGE_SIZES,
  pageRangeLabel,
} from "#app/features/library/utils/library-view";
import { useActiveOrg, useCanManage } from "#app/features/organizations";
import {
  STATUS_LABELS,
  VIDEO_STATUSES,
  VideoCard,
  videoListQueryOptions,
  videoTagsQueryOptions,
} from "#app/features/videos";

interface AllVideosPageProps {
  filters: AllVideosFilters;
  onFiltersChange: (change: Partial<AllVideosFilters>) => void;
}

const VIEW_OPTIONS = [
  { value: "list", label: <List />, ariaLabel: "List view" },
  { value: "grid", label: <LayoutGrid />, ariaLabel: "Grid view" },
] as const;

function isStatus(value: string): value is VideoStatus {
  return (VIDEO_STATUSES as readonly string[]).includes(value);
}

function isRange(value: string): value is CreatedRange {
  return (CREATED_RANGES as readonly string[]).includes(value);
}

function isAccessFilter(value: string): value is AccessFilter {
  return (ACCESS_FILTERS as readonly string[]).includes(value);
}

function isPageSize(value: number): value is PageSize {
  return (PAGE_SIZES as readonly number[]).includes(value);
}

function ExternalIdFilter({
  value,
  onApply,
}: {
  value: string | undefined;
  onApply: (value: string | undefined) => void;
}) {
  const [draft, setDraft] = useState(value ?? "");
  return (
    <form
      role="search"
      className="w-full sm:w-56"
      onSubmit={(event) => {
        event.preventDefault();
        onApply(draft.trim() || undefined);
      }}
    >
      <InputGroup className="h-8">
        <InputGroupAddon>
          <Search />
        </InputGroupAddon>
        <InputGroupInput
          type="search"
          aria-label="External ID"
          placeholder="External ID, then Enter"
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            if (event.target.value === "" && value) onApply(undefined);
          }}
        />
      </InputGroup>
    </form>
  );
}

/** Every video in the organization, newest first, a page at a time, with server-side filters. */
export function AllVideosPage({ filters, onFiltersChange }: AllVideosPageProps) {
  const { id: orgId } = useActiveOrg();
  const canManage = useCanManage();
  const [uploading, setUploading] = useState(false);
  const [now] = useState(() => Date.now());
  const list = useQuery(
    videoListQueryOptions(orgId, {
      page: filters.page,
      limit: filters.limit,
      status: filters.status,
      createdAfter: createdAfterFor(filters.created, now),
      externalId: filters.externalId,
      tag: filters.tag,
      ...accessQuery(filters.access),
    }),
  );
  const tags = useQuery(videoTagsQueryOptions(orgId));
  const videos = list.data?.videos ?? [];
  const total = list.data?.total ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / filters.limit));
  const selection = useSelection(videos.map((video) => video.id));
  const filtered =
    filters.status !== undefined ||
    filters.created !== "any" ||
    filters.externalId !== undefined ||
    filters.tag !== undefined ||
    filters.access !== undefined;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="All videos"
        description="Every video in the organization, across folders, newest first."
        actions={
          <Button
            onClick={() => {
              setUploading(true);
            }}
          >
            <Upload />
            Upload
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <NativeSelect
          aria-label="Status"
          value={filters.status ?? ""}
          onChange={(event) => {
            const value = event.target.value;
            onFiltersChange({ status: isStatus(value) ? value : undefined, page: 1 });
          }}
        >
          <NativeSelectOption value="">Any status</NativeSelectOption>
          {VIDEO_STATUSES.map((status) => (
            <NativeSelectOption key={status} value={status}>
              {STATUS_LABELS[status]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label="Created"
          value={filters.created}
          onChange={(event) => {
            if (isRange(event.target.value)) onFiltersChange({ created: event.target.value, page: 1 });
          }}
        >
          {CREATED_RANGES.map((range) => (
            <NativeSelectOption key={range} value={range}>
              {CREATED_RANGE_LABELS[range]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label="Tag"
          value={filters.tag ?? ""}
          onChange={(event) => {
            onFiltersChange({ tag: event.target.value || undefined, page: 1 });
          }}
        >
          <NativeSelectOption value="">Any tag</NativeSelectOption>
          {filters.tag && !tags.data?.some((entry) => entry.tag === filters.tag) ? (
            <NativeSelectOption value={filters.tag}>{filters.tag}</NativeSelectOption>
          ) : null}
          {(tags.data ?? []).map((entry) => (
            <NativeSelectOption key={entry.tag} value={entry.tag}>
              {entry.tag} ({entry.count})
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label="Accessibility"
          value={filters.access ?? ""}
          onChange={(event) => {
            const value = event.target.value;
            onFiltersChange({ access: isAccessFilter(value) ? value : undefined, page: 1 });
          }}
        >
          <NativeSelectOption value="">Any accessibility</NativeSelectOption>
          {ACCESS_FILTERS.map((access) => (
            <NativeSelectOption key={access} value={access}>
              {ACCESS_FILTER_LABELS[access]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <ExternalIdFilter
          key={filters.externalId ?? ""}
          value={filters.externalId}
          onApply={(externalId) => {
            onFiltersChange({ externalId, page: 1 });
          }}
        />
        {filtered ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              onFiltersChange({
                status: undefined,
                created: "any",
                externalId: undefined,
                tag: undefined,
                access: undefined,
                page: 1,
              });
            }}
          >
            Clear filters
          </Button>
        ) : null}
        <div className="ml-auto flex items-center gap-3">
          <span className="text-muted-foreground text-xs tabular-nums">
            {list.data ? `${total.toLocaleString("en-US")} ${total === 1 ? "video" : "videos"}` : null}
          </span>
          <SegmentedControl
            aria-label="View"
            value={filters.view}
            onValueChange={(view) => {
              onFiltersChange({ view });
            }}
            options={VIEW_OPTIONS}
          />
        </div>
      </div>

      {list.isPending ? <Skeleton className="h-64 w-full" /> : null}
      {list.isError ? (
        <ErrorState
          title="Could not load the videos"
          error={list.error}
          onRetry={() => {
            void list.refetch();
          }}
        />
      ) : null}
      {list.data && videos.length === 0 ? (
        <EmptyState
          icon={Clapperboard}
          title={filtered ? "No videos match these filters" : "No videos yet"}
          description={filtered ? "Change or clear the filters to see more." : "Upload a video to see it here."}
        />
      ) : null}

      {videos.length > 0 && filters.view === "list" ? <LibraryTable videos={videos} selection={selection} /> : null}
      {videos.length > 0 && filters.view === "grid" ? (
        <div className="grid gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {videos.map((video) => (
            <VideoCard
              key={video.id}
              video={video}
              actions={<VideoActionsMenu video={video} />}
              selection={{
                selected: selection.isSelected(video.id),
                selecting: selection.count > 0,
                onSelectedChange: () => {
                  selection.toggle(video.id);
                },
              }}
            />
          ))}
        </div>
      ) : null}

      {list.data && total > 0 ? (
        <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-muted-foreground flex items-center gap-2 text-xs">
            <span>Rows per page</span>
            <NativeSelect
              size="sm"
              aria-label="Rows per page"
              value={String(filters.limit)}
              onChange={(event) => {
                const limit = Number(event.target.value);
                if (isPageSize(limit)) onFiltersChange({ limit, page: 1 });
              }}
            >
              {PAGE_SIZES.map((size) => (
                <NativeSelectOption key={size} value={String(size)}>
                  {size}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground text-xs tabular-nums">
              {pageRangeLabel(filters.page, filters.limit, total)}
            </span>
            <Button
              variant="outline"
              size="icon-sm"
              aria-label="Previous page"
              disabled={filters.page <= 1}
              onClick={() => {
                onFiltersChange({ page: filters.page - 1 });
              }}
            >
              <ChevronLeft />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              aria-label="Next page"
              disabled={filters.page >= lastPage}
              onClick={() => {
                onFiltersChange({ page: filters.page + 1 });
              }}
            >
              <ChevronRight />
            </Button>
          </div>
        </nav>
      ) : null}

      <BulkActionBar selection={selection} canManage={canManage} folderId={null} />
      <UploadDialog open={uploading} onOpenChange={setUploading} folderId={null} />
    </div>
  );
}
