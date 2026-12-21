import type { LiveSession } from "#app/features/live-streams/api/live-stream-queries";
import { formatDuration } from "#app/lib/format";

/** How a stream reaches viewers, in the words the list and the header use. */
export function deliveryLabel(stream: { mode: "standard" | "passthrough"; latency: "standard" | "low" }): string {
  if (stream.mode === "passthrough") return "Passthrough";
  return stream.latency === "low" ? "Low-Latency HLS" : "Standard";
}

export function visibilityLabel(visibility: "private" | "public"): string {
  return visibility === "public" ? "Public" : "Private";
}

/** A viewer count, or a dash when it is not known. */
export function viewerCount(viewers: number | null): string {
  return viewers === null ? "—" : viewers.toLocaleString("en-US");
}

/** Seconds a session ran, up to `now` while it is open. */
export function sessionSeconds(session: Pick<LiveSession, "startedAt" | "endedAt">, now: number): number {
  const end = session.endedAt === null ? now : new Date(session.endedAt).getTime();
  return Math.max(0, (end - new Date(session.startedAt).getTime()) / 1000);
}

export function sessionLength(session: Pick<LiveSession, "startedAt" | "endedAt">): string {
  return session.endedAt === null ? "—" : formatDuration(sessionSeconds(session, 0));
}

export function peakViewersLabel(peak: number | null): string | null {
  return peak === null ? null : `${peak.toLocaleString("en-US")} peak ${peak === 1 ? "viewer" : "viewers"}`;
}
