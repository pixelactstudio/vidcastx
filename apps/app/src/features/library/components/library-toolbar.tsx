import { LayoutGrid, List, Search } from "lucide-react";

import { InputGroup, InputGroupAddon, InputGroupInput } from "@vidcastx/ui/components/input-group";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { SegmentedControl } from "@vidcastx/ui/sdk/segmented-control";

import type { LibrarySort, LibraryView, StatusFilter } from "#app/features/library/utils/library-view";
import {
  LIBRARY_SORTS,
  SORT_LABELS,
  STATUS_FILTER_LABELS,
  STATUS_FILTERS,
} from "#app/features/library/utils/library-view";

const VIEW_OPTIONS = [
  { value: "grid", label: <LayoutGrid />, ariaLabel: "Grid view" },
  { value: "list", label: <List />, ariaLabel: "List view" },
] as const;

const STATUS_OPTIONS = STATUS_FILTERS.map((value) => ({ value, label: STATUS_FILTER_LABELS[value] }));

function isSort(value: string): value is LibrarySort {
  return (LIBRARY_SORTS as readonly string[]).includes(value);
}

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
}: LibraryToolbarProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <InputGroup className="h-8 w-full sm:w-64">
        <InputGroupAddon>
          <Search />
        </InputGroupAddon>
        <InputGroupInput
          type="search"
          aria-label="Filter by name"
          placeholder="Filter this folder"
          value={query}
          onChange={(event) => {
            onQueryChange(event.target.value);
          }}
        />
      </InputGroup>
      <SegmentedControl aria-label="Status" value={status} onValueChange={onStatusChange} options={STATUS_OPTIONS} />
      <div className="ml-auto flex items-center gap-2">
        <NativeSelect
          aria-label="Sort"
          value={sort}
          onChange={(event) => {
            if (isSort(event.target.value)) onSortChange(event.target.value);
          }}
        >
          {LIBRARY_SORTS.map((value) => (
            <NativeSelectOption key={value} value={value}>
              {SORT_LABELS[value]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <SegmentedControl aria-label="View" value={view} onValueChange={onViewChange} options={VIEW_OPTIONS} />
      </div>
    </div>
  );
}
