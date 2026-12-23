import { Pagination } from "@vidcastx/ui/components/pagination";

import type { Column } from "#app/components/data-table";
import type { OrganizationUsage } from "#app/features/analytics/api/usage";
import { DataTable } from "#app/components/data-table";
import { ListRow } from "#app/components/list-row";
import { formatCount, formatDay, formatExactTime } from "#app/features/analytics/utils/analytics-format";
import { isoDay } from "#app/features/analytics/utils/usage-chart-data";
import { formatBytes, formatViews } from "#app/lib/format";

type Day = OrganizationUsage["daily"][number];

const USAGE_PAGE_SIZES = [20, 50, 100] as const;

export const USAGE_COLUMNS: readonly Column<Day>[] = [
  { key: "day", header: "Day", cell: (day) => <span className="font-medium">{formatDay(day.day)}</span> },
  {
    key: "storage",
    header: "Storage",
    className: "text-right",
    cell: (day) => (day.storageBytes === null ? "—" : formatBytes(day.storageBytes)),
  },
  {
    key: "transcoded",
    header: "Transcoded",
    className: "text-right",
    cell: (day) => formatExactTime(day.encodedSeconds),
  },
  { key: "played", header: "Played", className: "text-right", cell: (day) => formatExactTime(day.deliveredSeconds) },
  { key: "views", header: "Views", className: "text-right", cell: (day) => formatCount(day.views) },
];

/** The days anything was used, newest first, a page at a time. */
export function UsageDays({
  days,
  page,
  size,
  onPageChange,
}: {
  days: readonly Day[];
  page: number;
  size: number;
  onPageChange: (page: number, size: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(days.length / size));
  const current = Math.min(page, pages);
  const start = (current - 1) * size;
  const rows = days.slice(start, start + size);
  return (
    <>
      <DataTable
        label="Usage per day"
        columns={USAGE_COLUMNS}
        rows={rows}
        rowKey={(day) => isoDay(day.day)}
        phone={(day) => (
          <ListRow
            key={isoDay(day.day)}
            title={formatDay(day.day)}
            description={`${formatExactTime(day.deliveredSeconds)} · ${formatViews(day.views)}`}
          />
        )}
      />
      {days.length > USAGE_PAGE_SIZES[0] ? (
        <Pagination
          summary={`${String(start + 1)}–${String(start + rows.length)} of ${formatCount(days.length)} days`}
          pageSize={{
            value: size,
            options: USAGE_PAGE_SIZES,
            onChange: (next) => {
              onPageChange(1, next);
            },
          }}
          onPrevious={
            current > 1
              ? () => {
                  onPageChange(current - 1, size);
                }
              : undefined
          }
          onNext={
            current < pages
              ? () => {
                  onPageChange(current + 1, size);
                }
              : undefined
          }
        />
      ) : null}
    </>
  );
}
