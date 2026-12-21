import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Clapperboard, Link2, SearchX, Upload, X } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { AllVideosFilters } from "#app/features/library/utils/library-view";
import type { UploadSource } from "#app/features/library/validator/library-schema";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { BulkActionBar } from "#app/features/library/components/bulk-action-bar";
import { LibraryTable } from "#app/features/library/components/library-table";
import { FiltersPopover, FilterSelect, SearchField, ViewSwitch } from "#app/features/library/components/list-toolbar";
import { Pager } from "#app/features/library/components/pager";
import { UploadDialog } from "#app/features/library/components/upload-dialog";
import { VideoActionsMenu } from "#app/features/library/components/video-actions-menu";
import { useSelection } from "#app/features/library/hooks/use-selection";
import { activeFilters, NO_FILTERS } from "#app/features/library/utils/active-filters";
import {
  ACCESS_FILTER_LABELS,
  ACCESS_FILTERS,
  accessQuery,
  CREATED_RANGE_LABELS,
  CREATED_RANGES,
  createdAfterFor,
  PAGE_SIZES,
  VIDEO_TYPE_LABELS,
  VIDEO_TYPES,
} from "#app/features/library/utils/library-view";
import { useActiveOrg, useCanEdit, useCanManage } from "#app/features/organizations";
import {
  STATUS_LABELS,
  VIDEO_STATUSES,
  VideoCard,
  videoCountQueryOptions,
  videoListQueryOptions,
  videoTagsQueryOptions,
} from "#app/features/videos";

interface AllVideosPageProps {
  filters: AllVideosFilters;
  onFiltersChange: (change: Partial<AllVideosFilters>) => void;
}

const SEARCH_DEBOUNCE_MS = 300;

const STATUS_OPTIONS = VIDEO_STATUSES.map((value) => ({ value, label: STATUS_LABELS[value] }));
const CREATED_OPTIONS = CREATED_RANGES.filter((value) => value !== "any").map((value) => ({
  value,
  label: CREATED_RANGE_LABELS[value],
}));
const TYPE_OPTIONS = VIDEO_TYPES.map((value) => ({ value, label: VIDEO_TYPE_LABELS[value] }));
const ACCESS_OPTIONS = ACCESS_FILTERS.map((value) => ({ value, label: ACCESS_FILTER_LABELS[value] }));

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
    <SearchField
      label="Search titles, IDs and tags"
      placeholder="Search titles, IDs and tags"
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

function Filters({ filters, onFiltersChange }: AllVideosPageProps) {
  const { id: orgId } = useActiveOrg();
  const tags = useQuery(videoTagsQueryOptions(orgId));
  const tagOptions = (tags.data ?? []).map((entry) => ({
    value: entry.tag,
    label: `${entry.tag} (${String(entry.count)})`,
  }));
  // A tag nobody uses any more can still be in a shared link.
  if (filters.tag && !tagOptions.some((option) => option.value === filters.tag)) {
    tagOptions.unshift({ value: filters.tag, label: filters.tag });
  }

  return (
    <FiltersPopover count={activeFilters(filters).length}>
      <FilterSelect
        label="Status"
        anyLabel="Any status"
        value={filters.status}
        options={STATUS_OPTIONS}
        onValueChange={(status) => {
          onFiltersChange({ status, page: 1 });
        }}
      />
      <FilterSelect
        label="Added"
        anyLabel="Any time"
        value={filters.created === "any" ? undefined : filters.created}
        options={CREATED_OPTIONS}
        onValueChange={(created) => {
          onFiltersChange({ created: created ?? "any", page: 1 });
        }}
      />
      <FilterSelect
        label="Type"
        anyLabel="Any type"
        value={filters.type}
        options={TYPE_OPTIONS}
        onValueChange={(type) => {
          onFiltersChange({ type, page: 1 });
        }}
      />
      <FilterSelect
        label="Tag"
        anyLabel="Any tag"
        value={filters.tag}
        options={tagOptions}
        onValueChange={(tag) => {
          onFiltersChange({ tag, page: 1 });
        }}
      />
      <FilterSelect
        label="Accessibility"
        anyLabel="Any accessibility"
        value={filters.access}
        options={ACCESS_OPTIONS}
        onValueChange={(access) => {
          onFiltersChange({ access, page: 1 });
        }}
      />
    </FiltersPopover>
  );
}

/** One chip per filter that is on; a chip takes its filter off. */
function FilterChips({ filters, onFiltersChange }: AllVideosPageProps) {
  const active = activeFilters(filters);
  if (active.length === 0) return null;
  return (
    <div className="-mt-2 flex flex-wrap items-center gap-2">
      {active.map((filter) => (
        <button
          key={filter.key}
          type="button"
          aria-label={`Remove filter ${filter.label}`}
          className="border-input bg-background text-secondary-foreground hover:bg-secondary focus-visible:ring-ring/40 flex h-6 items-center gap-1 rounded-sm border pr-1.5 pl-2 text-xs font-medium shadow-xs outline-none focus-visible:ring-4"
          onClick={() => {
            onFiltersChange({ [filter.key]: NO_FILTERS[filter.key], page: 1 });
          }}
        >
          {filter.label}
          <X className="text-quaternary size-3" aria-hidden />
        </button>
      ))}
      <Button
        variant="ghost"
        size="xs"
        onClick={() => {
          onFiltersChange({ ...NO_FILTERS, page: 1 });
        }}
      >
        Clear filters
      </Button>
    </div>
  );
}

/** Every video in the organization, newest first, a page at a time, with server-side filters. */
export function AllVideosPage({ filters, onFiltersChange }: AllVideosPageProps) {
  const { id: orgId } = useActiveOrg();
  const canManage = useCanManage();
  const canEdit = useCanEdit();
  const [uploading, setUploading] = useState<{ open: boolean; source: UploadSource }>({ open: false, source: "file" });
  const [now] = useState(() => Date.now());
  const list = useQuery(
    videoListQueryOptions(orgId, {
      page: filters.page,
      limit: filters.limit,
      status: filters.status,
      createdAfter: createdAfterFor(filters.created, now),
      q: filters.q,
      type: filters.type,
      tag: filters.tag,
      ...accessQuery(filters.access),
    }),
  );
  const everything = useQuery(videoCountQueryOptions(orgId));
  const videos = list.data?.videos ?? [];
  const total = list.data?.total ?? 0;
  const selection = useSelection(videos.map((video) => video.id));
  const filtered = filters.q !== undefined || activeFilters(filters).length > 0;
  const all = everything.data ?? total;

  const pager =
    total > 0 ? (
      <Pager
        page={filters.page}
        limit={filters.limit}
        total={total}
        onPageChange={(page) => {
          onFiltersChange({ page });
        }}
        className={filters.view === "list" ? "border-t" : "px-0"}
      >
        <NativeSelect
          aria-label="Rows per page"
          value={String(filters.limit)}
          onChange={(event) => {
            const limit = PAGE_SIZES.find((size) => String(size) === event.target.value);
            if (limit) onFiltersChange({ limit, page: 1 });
          }}
        >
          {PAGE_SIZES.map((size) => (
            <NativeSelectOption key={size} value={String(size)}>
              {size} per page
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Pager>
    ) : null;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="All videos"
        description="Every video in the organization, across folders, newest first."
        actions={
          canEdit ? (
            <>
              <Button
                variant="outline"
                onClick={() => {
                  setUploading({ open: true, source: "url" });
                }}
              >
                <Link2 />
                Import from URL
              </Button>
              <Button
                onClick={() => {
                  setUploading({ open: true, source: "file" });
                }}
              >
                <Upload />
                Upload
              </Button>
            </>
          ) : undefined
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <VideoSearch
          value={filters.q}
          onApply={(q) => {
            onFiltersChange({ q, page: 1 });
          }}
        />
        <Filters filters={filters} onFiltersChange={onFiltersChange} />
        <div className="ml-auto flex items-center gap-3">
          <span className="text-muted-foreground text-sm tabular-nums">
            {list.data
              ? `${filtered ? `${total.toLocaleString("en-US")} of ` : ""}${all.toLocaleString("en-US")} ${all === 1 ? "video" : "videos"}`
              : null}
          </span>
          <ViewSwitch
            view={filters.view}
            onViewChange={(view) => {
              onFiltersChange({ view });
            }}
          />
        </div>
      </div>
      <FilterChips filters={filters} onFiltersChange={onFiltersChange} />

      {list.isPending ? <Skeleton className="h-64 w-full rounded-xl" /> : null}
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
          icon={filtered ? SearchX : Clapperboard}
          title={filtered ? "No videos match these filters" : "No videos yet"}
          description={filtered ? "Change or clear the filters to see more." : "Upload a video to see it here."}
        />
      ) : null}

      {videos.length > 0 && filters.view === "list" ? (
        <LibraryTable videos={videos} selection={selection} footer={pager} />
      ) : null}
      {videos.length > 0 && filters.view === "grid" ? (
        <>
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
          {pager}
        </>
      ) : null}

      <BulkActionBar videos={videos} selection={selection} canManage={canManage} folderId={null} />
      <UploadDialog
        open={uploading.open}
        onOpenChange={(open) => {
          setUploading((current) => ({ ...current, open }));
        }}
        folderId={null}
        initialSource={uploading.source}
      />
    </div>
  );
}
