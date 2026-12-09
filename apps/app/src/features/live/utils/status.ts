type BadgeVariant = "default" | "secondary" | "destructive" | "outline";

export type SimulcastStatus = "idle" | "starting" | "live" | "retrying" | "failed";
export type LiveStreamStatus = "idle" | "connected" | "active" | "disconnected" | "disabled";

export const SIMULCAST_STATUS_LABELS: Record<SimulcastStatus, string> = {
  idle: "Idle",
  starting: "Starting",
  live: "Live",
  retrying: "Retrying",
  failed: "Failed",
};

export function simulcastBadgeVariant(status: SimulcastStatus): BadgeVariant {
  if (status === "live") return "default";
  if (status === "failed") return "destructive";
  return status === "idle" ? "outline" : "secondary";
}

export const LIVE_STREAM_STATUS_LABELS: Record<LiveStreamStatus, string> = {
  idle: "Idle",
  connected: "Connected",
  active: "Live",
  disconnected: "Reconnecting",
  disabled: "Disabled",
};

export function liveStreamBadgeVariant(status: LiveStreamStatus): BadgeVariant {
  if (status === "active") return "default";
  if (status === "disabled") return "outline";
  return "secondary";
}
