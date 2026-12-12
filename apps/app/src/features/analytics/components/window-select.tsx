import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";

import type { AnalyticsWindow } from "#app/features/analytics/api/analytics";
import { ANALYTICS_WINDOWS } from "#app/features/analytics/api/analytics";

function windowOf(value: string): AnalyticsWindow | null {
  return ANALYTICS_WINDOWS.find((days) => String(days) === value) ?? null;
}

/** Picks how many days back a report covers. */
export function WindowSelect({
  id,
  value,
  onChange,
}: {
  id: string;
  value: AnalyticsWindow;
  onChange: (days: AnalyticsWindow) => void;
}) {
  return (
    <NativeSelect
      id={id}
      aria-label="Period"
      value={String(value)}
      onChange={(event) => {
        const days = windowOf(event.target.value);
        if (days !== null) onChange(days);
      }}
    >
      {ANALYTICS_WINDOWS.map((days) => (
        <NativeSelectOption key={days} value={String(days)}>
          Last {days} days
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}
