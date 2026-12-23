import { SegmentedControl } from "@vidcastx/ui/sdk/segmented-control";

import type { AnalyticsRange } from "#app/features/analytics/utils/analytics-range";
import { ANALYTICS_RANGES, RANGE_LABELS } from "#app/features/analytics/utils/analytics-range";

const OPTIONS = ANALYTICS_RANGES.map((value) => ({ value, label: RANGE_LABELS[value] }));

/** Picks how far back a report looks. */
export function RangeControl({
  value,
  onChange,
}: {
  value: AnalyticsRange;
  onChange: (range: AnalyticsRange) => void;
}) {
  return <SegmentedControl aria-label="Period" value={value} onValueChange={onChange} options={OPTIONS} />;
}
