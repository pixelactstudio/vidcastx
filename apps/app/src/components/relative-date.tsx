import { useState } from "react";

import { formatDate, formatDateTime, formatRelative } from "#app/lib/format";
import { useHydrated } from "#app/lib/use-hydrated";

/** `2 days ago`, with the full date and time on hover. The server and the first render show the plain date. */
export function RelativeDate({ value }: { value: Date | string }) {
  const hydrated = useHydrated();
  const [now] = useState(() => Date.now());
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return <>—</>;
  return (
    <time dateTime={date.toISOString()} title={hydrated ? formatDateTime(date) : undefined}>
      {hydrated ? formatRelative(date, now) : formatDate(date, "UTC")}
    </time>
  );
}
