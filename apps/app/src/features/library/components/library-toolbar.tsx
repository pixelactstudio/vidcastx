import type { LibrarySort, LibraryView, StatusFilter } from "#app/features/library/utils/library-view";
import { ChoiceMenu, FilterMenu, SearchInput, Toolbar } from "#app/components/toolbar";
import { ViewSwitch } from "#app/features/library/components/view-switch";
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

const SORT_OPTIONS = LIBRARY_SORTS.map((value) => ({ value, label: SORT_LABELS[value] }));

interface LibraryToolbarProps {
  query: string;
  onQueryChange: (query: string) => void;
  status: StatusFilter;
  onStatusChange: (status: StatusFilter) => void;
  sort: LibrarySort;
  onSortChange: (sort: LibrarySort) => void;
  view: LibraryView;
  onViewChange: (view: LibraryView) => void;
}

/** Filter the folder by name and status, sort it, and switch between the grid and the list. */
export function LibraryToolbar({
  query,
  onQueryChange,
  status,
  onStatusChange,
  sort,
  onSortChange,
  view,
  onViewChange,
}: LibraryToolbarProps) {
  return (
    <Toolbar className="max-md:w-full">
      <SearchInput
        label="Filter by name"
        placeholder="Filter this folder"
        value={query}
        onValueChange={onQueryChange}
        className="w-56"
      />
      {/* On a phone the two quiet buttons start at the page's edge, as words. */}
      <div className="contents max-md:-ml-3.5 max-md:flex max-md:items-center">
        <FilterMenu
          label="Status"
          prefix="Status"
          anyLabel="All statuses"
          value={status === "all" ? undefined : status}
          options={STATUS_OPTIONS}
          onValueChange={(value) => {
            onStatusChange(value ?? "all");
          }}
        />
        <ChoiceMenu label="Sort" value={sort} options={SORT_OPTIONS} onValueChange={onSortChange} />
      </div>
      {/* A phone has one layout. */}
      <div className="max-md:hidden">
        <ViewSwitch view={view} onViewChange={onViewChange} />
      </div>
    </Toolbar>
  );
}
