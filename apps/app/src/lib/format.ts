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

/** `842`, `1.2k`, `48.2k`, `3.1M`. */
export function formatCompact(value: number): string {
  return value.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 1 }).replace("K", "k");
}

const RELATIVE_STEPS = [
  { unit: "year", seconds: 365 * 86_400 },
  { unit: "month", seconds: 30 * 86_400 },
  { unit: "week", seconds: 7 * 86_400 },
  { unit: "day", seconds: 86_400 },
  { unit: "hour", seconds: 3600 },
  { unit: "minute", seconds: 60 },
] as const;

/** `just now`, `42 min ago`, `yesterday`, `2 days ago`, `3 weeks ago`. */
export function formatRelative(value: Date | string, now: number): string {
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return "—";
  const seconds = Math.max(0, Math.floor((now - time) / 1000));
  const step = RELATIVE_STEPS.find((entry) => seconds >= entry.seconds);
  if (!step) return "just now";
  const count = Math.floor(seconds / step.seconds);
  if (step.unit === "day" && count === 1) return "yesterday";
  const unit = step.unit === "minute" ? "min" : `${step.unit}${count === 1 ? "" : "s"}`;
  return `${String(count)} ${unit} ago`;
}

/** `46 min`, `1 h 12 min`: how long something runs, for a summary line. */
export function formatLength(seconds: number): string {
  if (seconds < 60) return `${String(Math.round(seconds))} s`;
  const minutes = Math.round(seconds / 60);
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${String(hours)} h ${two(minutes % 60)} min` : `${String(minutes)} min`;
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

/** `Dec 4`, in the viewer's zone: a recent day, where the year goes without saying. */
export function formatShortDate(value: Date | string, timeZone?: string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone });
}

/** `11:08 AM`, in the viewer's zone. */
export function formatTime(value: Date | string, timeZone?: string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone });
}

/** The time for a moment of today (`1:52 PM`), the date for any other (`Dec 8, 2026`), in the viewer's zone. */
export function formatDayOrTime(value: Date | string, now = Date.now()): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  return date.toDateString() === new Date(now).toDateString() ? formatTime(date) : formatDate(date, undefined);
}

/** Date and time in the viewer's zone, e.g. `Dec 8, 2026, 3:04 PM`. Only for values shown after a client action. */
export function formatDateTime(value: Date | string, timeZone?: string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone });
}

const clock = (at: Date) => at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

/** `1:52 PM` today, `Dec 7, 4:18 PM` this year, with the year before that. In the viewer's time zone. */
export function formatWhen(value: string | Date, now = new Date()): string {
  const at = new Date(value);
  if (at.toDateString() === now.toDateString()) return clock(at);
  const day = at.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(at.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
  return `${day}, ${clock(at)}`;
}

/** `Dec 8, 2026` in the viewer's time zone. Only for values shown after a client action. */
export function formatDay(value: string | Date): string {
  return new Date(value).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

/** A narrow list's date: `2:14 PM` today, `Dec 2` this year, with the year before that. */
export function formatDayShort(value: string | Date, now = new Date()): string {
  const at = new Date(value);
  if (at.toDateString() === now.toDateString()) return clock(at);
  return at.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(at.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}
