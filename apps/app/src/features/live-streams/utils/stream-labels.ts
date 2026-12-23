import type { LiveSession } from "#app/features/live-streams/api/live-stream-queries";
import { formatDate, formatDuration, formatShortDate, formatTime } from "#app/lib/format";

export function modeLabel(mode: "standard" | "passthrough"): string {
  return mode === "standard" ? "Standard" : "Passthrough";
}

export function visibilityLabel(visibility: "private" | "public"): string {
  return visibility === "public" ? "Public" : "Private";
}

/** Seconds a session ran, up to `now` while it is open. */
export function sessionSeconds(session: Pick<LiveSession, "startedAt" | "endedAt">, now: number): number {
  const end = session.endedAt === null ? now : new Date(session.endedAt).getTime();
  return Math.max(0, (end - new Date(session.startedAt).getTime()) / 1000);
}

export function sessionLength(session: Pick<LiveSession, "startedAt" | "endedAt">): string {
  return session.endedAt === null ? "—" : formatDuration(sessionSeconds(session, 0));
}

function isSameDay(at: Date | string, now: number): boolean {
  return new Date(at).toDateString() === new Date(now).toDateString();
}

/** When a session started, in the viewer's zone: `Today, 11:08 AM`, `Dec 7, 4:40 PM`. */
export function sessionStart(startedAt: Date | string, now: number): string {
  return `${isSameDay(startedAt, now) ? "Today" : formatShortDate(startedAt)}, ${formatTime(startedAt)}`;
}

/** When a stream was last live, after those words: in full, and short for a phone. */
export function lastLive(session: Pick<LiveSession, "startedAt" | "endedAt">, now: number) {
  const at = session.endedAt ?? session.startedAt;
  if (isSameDay(at, now)) {
    const today = `today, ${formatTime(at)}`;
    return { full: today, short: today };
  }
  return { full: formatDate(at, undefined), short: formatShortDate(at) };
}
