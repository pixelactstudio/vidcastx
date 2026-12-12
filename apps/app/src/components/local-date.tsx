import { formatDate } from "#app/lib/format";
import { useHydrated } from "#app/lib/use-hydrated";

/**
 * A date in the viewer's time zone (WEB-34). The server and the first client render show UTC so
 * hydration matches; the date then switches to the browser's zone.
 */
export function LocalDate({ value }: { value: Date | string | null | undefined }) {
  const hydrated = useHydrated();
  const text = formatDate(value, hydrated ? undefined : "UTC");
  const date = typeof value === "string" ? new Date(value) : value;
  if (!date || Number.isNaN(date.getTime())) return <>{text}</>;
  return <time dateTime={date.toISOString()}>{text}</time>;
}
