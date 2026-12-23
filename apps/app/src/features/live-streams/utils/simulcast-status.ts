import type { Status } from "#app/components/status-badge";

type SimulcastStatus = "idle" | "starting" | "live" | "retrying" | "failed";

export const SIMULCAST_STATUS_LABELS = {
  idle: "Idle",
  starting: "Starting",
  live: "Live",
  retrying: "Retrying",
  failed: "Failed",
} as const satisfies Record<SimulcastStatus, Status>;
