/** A live stream's status, as the API reports it. */
export type LiveStreamStatus = "idle" | "connected" | "active" | "disconnected" | "disabled";

export const LIVE_STATUS_LABELS = {
  idle: "Idle",
  connected: "Connecting",
  active: "Live",
  disconnected: "Reconnecting",
  disabled: "Disabled",
} as const satisfies Record<LiveStreamStatus, string>;

/** What each status means for someone looking at the stream. */
export const LIVE_STATUS_DESCRIPTIONS = {
  idle: "No encoder is connected. Start streaming to go live.",
  connected: "An encoder is connected. Viewers can watch once the first segments are ready.",
  active: "Viewers can watch.",
  disconnected: "The encoder dropped. The session stays open for the reconnect window.",
  disabled: "Encoders are refused until the stream is enabled.",
} as const satisfies Record<LiveStreamStatus, string>;

/** What asks for confirmation before it is done. */
export type ConfirmableAction = "complete" | "disable" | "delete";

export type LiveStatusTone = "neutral" | "progress" | "live" | "danger";

export function liveStatusTone(status: LiveStreamStatus): LiveStatusTone {
  if (status === "active") return "live";
  if (status === "connected" || status === "disconnected") return "progress";
  if (status === "disabled") return "danger";
  return "neutral";
}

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

/** The list's status filter: everything, streams with an open session, idle ones, or disabled ones. */
export const LIVE_FILTERS = ["all", "live", "idle", "disabled"] as const;
export type LiveFilter = (typeof LIVE_FILTERS)[number];

export const LIVE_FILTER_LABELS = {
  all: "All",
  live: "Live",
  idle: "Idle",
  disabled: "Disabled",
} as const satisfies Record<LiveFilter, string>;

export function matchesLiveFilter(status: LiveStreamStatus, filter: LiveFilter): boolean {
  if (filter === "all") return true;
  if (filter === "live") return isLiveStatus(status);
  return status === filter;
}
