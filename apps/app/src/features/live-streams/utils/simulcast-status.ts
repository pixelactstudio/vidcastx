type BadgeVariant = "default" | "secondary" | "destructive" | "outline";

type SimulcastStatus = "idle" | "starting" | "live" | "retrying" | "failed";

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
