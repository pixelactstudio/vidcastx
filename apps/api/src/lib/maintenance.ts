import { env } from "../env";

/**
 * MAINTENANCE_MODE: `off` (default), or `read-only` for upgrades, backups and incidents. Read-only,
 * every change through `/api/v1` answers 503, the dispatcher and the jobs that write (reaper, trash
 * purge, upload timeout) pause, and playback, browsing and sign-in keep working. Mutable for tests.
 */
export type MaintenanceMode = "off" | "read-only";

export const maintenance: { mode: MaintenanceMode } = {
  // oxlint-disable-next-line typescript/no-unnecessary-condition -- undefined when env validation is skipped
  mode: env.MAINTENANCE_MODE ?? "off",
};

export function isReadOnly(): boolean {
  return maintenance.mode === "read-only";
}

const CHANGES = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** True when read-only mode refuses this request: a change through the public API. */
export function refusedByMaintenance(method: string, pathname: string): boolean {
  return isReadOnly() && CHANGES.has(method.toUpperCase()) && pathname.startsWith("/api/v1/");
}

export const MAINTENANCE_RESPONSE = {
  error: "This server is in read-only maintenance. Changes are refused until it ends; try again later.",
} as const;
