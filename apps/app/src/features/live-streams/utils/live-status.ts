import type { Status } from "#app/components/status-badge";

/** A live stream's status, as the API reports it. */
export type LiveStreamStatus = "idle" | "connected" | "active" | "disconnected" | "disabled";

export const LIVE_STATUS_LABELS = {
  idle: "Idle",
  connected: "Connecting",
  active: "Live",
  disconnected: "Reconnecting",
  disabled: "Disabled",
} as const satisfies Record<LiveStreamStatus, Status>;

/** What asks for confirmation before it is done. */
export type ConfirmableAction = "complete" | "disable" | "delete";

/** Whether the stream has an open session (an encoder is, or was just, publishing). Mirrors the API. */
export function isLiveStatus(status: LiveStreamStatus): boolean {
  return status === "connected" || status === "active" || status === "disconnected";
}

/** How often the stream page reads the stream: it can go live at any moment. */
export const STREAM_POLL_MS = 5000;
/** How often the list reads the streams. */
export const LIST_POLL_MS = 10_000;
/** How often the health card reads a live stream's health (the worker samples every ~10 s). */
export const HEALTH_POLL_MS = 5000;
/** How often the sessions table refreshes while live (a recording's video appears after the session). */
export const SESSIONS_POLL_MS = 10_000;

/**
 * Polls, except after a first load that failed: each poll would swap the error and
 * its "Try again" back to the skeleton.
 */
export function pollUnlessFailed(ms: number) {
  return (query: { state: { status: "pending" | "error" | "success"; data?: object } }) =>
    query.state.status === "error" && query.state.data === undefined ? false : ms;
}

/** The list's status filter: everything, streams with an open session, idle ones, or disabled ones. */
export const LIVE_FILTERS = ["all", "live", "idle", "disabled"] as const;
export type LiveFilter = (typeof LIVE_FILTERS)[number];

export const LIVE_FILTER_LABELS = {
  all: "All",
  live: "Live now",
  idle: "Idle",
  disabled: "Disabled",
} as const satisfies Record<LiveFilter, string>;

/** What a status filter asks the API for; "Live now" is every stream with an open session. */
export function liveFilterQuery(filter: LiveFilter): { live?: boolean; status?: "idle" | "disabled" } {
  if (filter === "live") return { live: true };
  return filter === "all" ? {} : { status: filter };
}
