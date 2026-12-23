import type { Column } from "#app/components/data-table";
import type { OrganizationUsage } from "#app/features/analytics/api/usage";
import { formatCount, formatDay, formatExactTime } from "#app/features/analytics/utils/analytics-format";
import { formatBytes } from "#app/lib/format";

export type UsageDay = OrganizationUsage["daily"][number];

/** The columns of the usage table, used by the loaded table and its skeleton. */
export const USAGE_COLUMNS: readonly Column<UsageDay>[] = [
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
