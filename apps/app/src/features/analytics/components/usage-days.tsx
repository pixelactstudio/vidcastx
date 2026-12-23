import { Pagination } from "@vidcastx/ui/components/pagination";

import type { UsageDay } from "#app/features/analytics/constants/usage-columns";
import { DataTable } from "#app/components/data-table";
import { ListRow } from "#app/components/list-row";
import { USAGE_COLUMNS } from "#app/features/analytics/constants/usage-columns";
import { formatCount, formatDay, formatExactTime } from "#app/features/analytics/utils/analytics-format";
import { isoDay } from "#app/features/analytics/utils/usage-chart-data";
import { formatViews } from "#app/lib/format";

const USAGE_PAGE_SIZES = [20, 50, 100] as const;

/** The days anything was used, newest first, a page at a time. */
export function UsageDays({
  days,
  page,
  size,
  onPageChange,
}: {
  days: readonly UsageDay[];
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
