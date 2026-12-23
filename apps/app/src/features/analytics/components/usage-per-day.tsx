import { useState } from "react";
import { BarChart01 } from "@untitledui/icons";

import { SegmentedControl } from "@vidcastx/ui/sdk/segmented-control";

import type { OrganizationUsage } from "#app/features/analytics/api/usage";
import type { UsageMetric } from "#app/features/analytics/utils/usage-chart-data";
import { EmptyState } from "#app/components/empty-state";
import { Section } from "#app/components/section";
import { UsageChart } from "#app/features/analytics/components/usage-chart";
import { UsageDays } from "#app/features/analytics/components/usage-days";
import { formatDay } from "#app/features/analytics/utils/analytics-format";
import { isoDay, USAGE_METRICS } from "#app/features/analytics/utils/usage-chart-data";
import { formatBytes, formatDate } from "#app/lib/format";

const OPTIONS = (["played", "transcoded", "storage", "views"] as const).map((value) => ({
  value,
  label: USAGE_METRICS[value].label,
}));

/** `Dec 1 to Dec 8`, with the years once the two differ. */
function rangeText(from: string | Date, to: string | Date): string {
  const [first, last] = [isoDay(from), isoDay(to)];
  const format = first.slice(0, 4) === last.slice(0, 4) ? formatDay : formatDate;
  return `${format(first)} to ${format(last)}`;
}

/** The chart of one measure and the table of the days behind it. */
export function UsagePerDay({
  usage,
  page,
  size,
  onPageChange,
}: {
  usage: OrganizationUsage;
  page: number;
  size: number;
  onPageChange: (page: number, size: number) => void;
}) {
  const [metric, setMetric] = useState<UsageMetric>("played");
  const used = usage.daily
    .filter((day) => day.storageBytes !== null || day.encodedSeconds > 0 || day.deliveredSeconds > 0 || day.views > 0)
    .toReversed();

  if (used.length === 0) {
    return (
      <Section title="Per day">
        <EmptyState
          icon={BarChart01}
          title="Nothing was used in this period"
          description="Storage, transcoding and playback appear here, one line for each day."
        />
      </Section>
    );
  }

  const peak = usage.totals.peakStorageBytes;
  return (
    <Section
      title="Per day"
      description={
        <>
          {rangeText(usage.from, usage.to)}
          <span className="max-md:hidden">
            .{peak === null ? "" : ` Storage was at most ${formatBytes(peak)}.`} Days without use are left out.
          </span>
        </>
      }
      actions={<SegmentedControl aria-label="Measure" value={metric} onValueChange={setMetric} options={OPTIONS} />}
    >
      <UsageChart daily={usage.daily} metric={metric} />
      <UsageDays days={used} page={page} size={size} onPageChange={onPageChange} />
    </Section>
  );
}
