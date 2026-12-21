type SimulcastStatus = "idle" | "starting" | "live" | "retrying" | "failed";

export const SIMULCAST_STATUS_LABELS: Record<SimulcastStatus, string> = {
  idle: "Idle",
  starting: "Starting",
  live: "Live",
  retrying: "Retrying",
  failed: "Failed",
};
