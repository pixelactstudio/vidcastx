const two = (value: number) => String(value).padStart(2, "0");

/** `1:05`, `1:02:03`; an em dash when the duration is unknown. */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return "—";
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return hours > 0 ? `${String(hours)}:${two(minutes)}:${two(secs)}` : `${String(minutes)}:${two(secs)}`;
}

/** `1 view`, `1,234 views`. */
export function formatViews(views: number): string {
  return `${views.toLocaleString("en-US")} ${views === 1 ? "view" : "views"}`;
}

const BYTE_UNITS = ["B", "KB", "MB", "GB", "TB"] as const;

/** `12.3 MB`. Uses 1024-based units. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), BYTE_UNITS.length - 1);
  const value = bytes / 1024 ** exponent;
  const text = exponent === 0 || value >= 100 ? value.toFixed(0) : value.toFixed(1);
  return `${text} ${BYTE_UNITS[exponent] ?? "B"}`;
}

/**
 * Date for lists and detail pages, e.g. `Dec 8, 2026`. UTC by default, which is what the server renders;
 * `<LocalDate>` switches to the viewer's zone (`timeZone` undefined) once the page has hydrated.
 */
export function formatDate(value: Date | string | null | undefined, timeZone: string | undefined = "UTC"): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone });
}

/** Date and time in the viewer's zone, e.g. `Dec 8, 2026, 3:04 PM`. Only for values shown after a client action. */
export function formatDateTime(value: Date | string, timeZone?: string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone });
}
