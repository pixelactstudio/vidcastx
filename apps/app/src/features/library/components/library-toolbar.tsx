import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";

import type { LibrarySort, LibraryView, StatusFilter } from "#app/features/library/utils/library-view";
import { FiltersPopover, FilterSelect, SearchField, ViewSwitch } from "#app/features/library/components/list-toolbar";
import {
  LIBRARY_SORTS,
  SORT_LABELS,
  STATUS_FILTER_LABELS,
  STATUS_FILTERS,
} from "#app/features/library/utils/library-view";

const STATUS_OPTIONS = STATUS_FILTERS.filter((value) => value !== "all").map((value) => ({
  value,
  label: STATUS_FILTER_LABELS[value],
}));

interface LibraryToolbarProps {
  query: string;
  onQueryChange: (query: string) => void;
  status: StatusFilter;
  onStatusChange: (status: StatusFilter) => void;
  sort: LibrarySort;
  onSortChange: (sort: LibrarySort) => void;
  view: LibraryView;
  onViewChange: (view: LibraryView) => void;
  /** `24 videos · 3 folders`. */
  summary: string | null;
}

/** Filter by name and status, sort, and switch between the grid and the list. */
export function LibraryToolbar({
  query,
  onQueryChange,
  status,
  onStatusChange,
  sort,
  onSortChange,
  view,
  onViewChange,
  summary,
}: LibraryToolbarProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <SearchField
        label="Filter by name"
        placeholder="Filter this folder"
        value={query}
        onValueChange={onQueryChange}
      />
      <FiltersPopover count={status === "all" ? 0 : 1}>
        <FilterSelect
          label="Status"
          anyLabel="Any status"
          value={status === "all" ? undefined : status}
          options={STATUS_OPTIONS}
          onValueChange={(value) => {
            onStatusChange(value ?? "all");
          }}
        />
      </FiltersPopover>
      <NativeSelect
        aria-label="Sort"
        value={sort}
        onChange={(event) => {
          const next = LIBRARY_SORTS.find((value) => value === event.target.value);
          if (next) onSortChange(next);
        }}
      >
        {LIBRARY_SORTS.map((value) => (
          <NativeSelectOption key={value} value={value}>
            {SORT_LABELS[value]}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <div className="ml-auto flex items-center gap-3">
        <span className="text-muted-foreground hidden text-sm tabular-nums sm:inline">{summary}</span>
        <ViewSwitch view={view} onViewChange={onViewChange} />
      </div>
    </div>
  );
}
