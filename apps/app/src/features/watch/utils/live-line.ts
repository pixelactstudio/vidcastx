/** A date from the API, which the client may hand over as text or as a `Date`. */
type Moment = string | Date | null;

interface LiveTimes {
  startedAt: Moment;
  lastSessionEndedAt: Moment;
}

/** "Live since 11:08 AM", "Ended today at 1:15 PM" or "Ended Dec 6 at 1:15 PM"; null before the first session. */
export function liveLine({ startedAt, lastSessionEndedAt }: LiveTimes, now: Date, timeZone?: string): string | null {
  const at = (date: Date) => date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone });
  const day = (date: Date) =>
    date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone });
  if (startedAt !== null) return `Live since ${at(new Date(startedAt))}`;
  if (lastSessionEndedAt === null) return null;
  const ended = new Date(lastSessionEndedAt);
  const on = day(ended) === day(now) ? "today" : day(ended).replace(`, ${String(now.getFullYear())}`, "");
  return `Ended ${on} at ${at(ended)}`;
}
