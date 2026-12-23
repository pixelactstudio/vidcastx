import { useState } from "react";

import { formatDate, formatDayOrTime } from "#app/lib/format";
import { useHydrated } from "#app/lib/use-hydrated";

/**
 * A date in the viewer's time zone (WEB-34). The server and the first client render show UTC so
 * hydration matches; the date then switches to the browser's zone. With `timeToday`, as in tables,
 * something of today shows its time.
 */
export function LocalDate({
  value,
  timeToday = false,
}: {
  value: Date | string | null | undefined;
  timeToday?: boolean;
}) {
  const hydrated = useHydrated();
  const [now] = useState(() => Date.now());
  const date = typeof value === "string" ? new Date(value) : value;
  if (!date || Number.isNaN(date.getTime())) return <>—</>;
  const text = hydrated && timeToday ? formatDayOrTime(date, now) : formatDate(date, hydrated ? undefined : "UTC");
  return <time dateTime={date.toISOString()}>{text}</time>;
}
