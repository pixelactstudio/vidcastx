import type { ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronSelectorVertical } from "@untitledui/icons";

import { Checkbox } from "@vidcastx/ui/components/checkbox";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";
import { cn } from "@vidcastx/ui/lib/utils";

import type { Selection } from "#app/lib/use-selection";

export interface Column<T> {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  sortable?: boolean;
  /** For both the head and the cells: a width, `text-right`, or hiding under a width (`max-xl:hidden`). */
  className?: string;
  /** What a loading row shows here instead of one grey bar; `null` for nothing. */
  skeleton?: ReactNode;
}

export interface TableSort {
  key: string;
  direction: "asc" | "desc";
}

interface DataTableProps<T> {
  /** Names the table. */
  label: string;
  columns: readonly Column<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  sort?: TableSort;
  onSortChange?: (sort: TableSort) => void;
  /** Adds the checkbox column. */
  selection?: Selection;
  /** Names a row for its checkbox. */
  rowLabel?: (row: T) => string;
  /** A row this refuses has no checkbox. Give `selection` the ids of the others only. */
  isSelectable?: (row: T) => boolean;
  /** While the rows load: how many grey ones to show, under the same head. */
  loading?: number;
  /** The same row on a phone: a `ListRow`. */
  phone: (row: T) => ReactNode;
}

function SortButton({
  column,
  sort,
  onSortChange,
}: {
  column: { key: string; header: ReactNode };
  sort: TableSort | undefined;
  onSortChange: (sort: TableSort) => void;
}) {
  const direction = sort?.key === column.key ? sort.direction : null;
  const Arrow = direction === "asc" ? ArrowUp : direction === "desc" ? ArrowDown : ChevronSelectorVertical;
  return (
    <button
      type="button"
      className="hover:text-foreground focus-visible:ring-ring inline-flex items-center gap-1 rounded-xs outline-none focus-visible:ring-2"
      onClick={() => {
        onSortChange({ key: column.key, direction: direction === "desc" ? "asc" : "desc" });
      }}
    >
      {column.header}
      <Arrow className="size-3.5" />
    </button>
  );
}

/** A table with sorting and selection from 768px, and the same rows as a list on a phone. */
export function DataTable<T>({
  label,
  columns,
  rows,
  rowKey,
  sort,
  onSortChange,
  selection,
  rowLabel,
  isSelectable,
  loading,
  phone,
}: DataTableProps<T>) {
  if (loading !== undefined) {
    const grey = Array.from({ length: loading }, (_, index) => index);
    return (
      <div role="status" aria-label={`Loading ${label}`}>
        <div className="max-md:hidden">
          <Table aria-hidden>
            <TableHeader>
              <TableRow>
                {selection ? <TableHead className="min-w-11" /> : null}
                {columns.map((column) => (
                  <TableHead key={column.key} className={column.className}>
                    {column.header}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {grey.map((index) => (
                <TableRow key={index}>
                  {selection ? (
                    <TableCell>
                      <Checkbox disabled />
                    </TableCell>
                  ) : null}
                  {columns.map((column, at) => (
                    <TableCell key={column.key} className={column.className}>
                      {column.skeleton === undefined ? (
                        <Skeleton className={cn("h-4", at === 0 ? "w-2/3" : "inline-block w-16")} />
                      ) : (
                        column.skeleton
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <div className="flex flex-col md:hidden">
          {grey.map((index) => (
            <div key={index} className="border-border flex h-14 items-center gap-4 border-b last:border-b-0">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="ml-auto h-4 w-20" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="max-md:hidden">
        <Table aria-label={label}>
          <TableHeader>
            <TableRow>
              {selection ? (
                <TableHead className="min-w-11">
                  <Checkbox
                    aria-label="Select all"
                    checked={selection.allSelected}
                    indeterminate={selection.count > 0 && !selection.allSelected}
                    onCheckedChange={(checked) => {
                      selection.setAll(checked);
                    }}
                  />
                </TableHead>
              ) : null}
              {columns.map((column) => (
                <TableHead
                  key={column.key}
                  className={column.className}
                  aria-sort={
                    sort?.key === column.key ? (sort.direction === "asc" ? "ascending" : "descending") : undefined
                  }
                >
                  {column.sortable && onSortChange ? (
                    <SortButton column={column} sort={sort} onSortChange={onSortChange} />
                  ) : (
                    column.header
                  )}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => {
              const id = rowKey(row);
              return (
                <TableRow key={id} data-state={selection?.isSelected(id) ? "selected" : undefined}>
                  {selection ? (
                    <TableCell>
                      {isSelectable?.(row) === false ? null : (
                        <Checkbox
                          aria-label={`Select ${rowLabel?.(row) ?? id}`}
                          checked={selection.isSelected(id)}
                          onCheckedChange={() => {
                            selection.toggle(id);
                          }}
                        />
                      )}
                    </TableCell>
                  ) : null}
                  {columns.map((column) => (
                    <TableCell key={column.key} className={cn("tabular-nums", column.className)}>
                      {column.cell(row)}
                    </TableCell>
                  ))}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      <ul aria-label={label} className="flex flex-col md:hidden">
        {rows.map((row) => phone(row))}
      </ul>
    </>
  );
}
