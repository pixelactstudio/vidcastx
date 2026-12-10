import type { SimulcastTargetStatus, simulcastTargets } from "@vidcastx/database/schema/live-stream-schema";
import { tryCatch } from "@server/utils/try-catch";
import { emitEvent } from "@server/webhooks/emit";

import { presentSimulcastTarget } from "./presenter";

type SimulcastTarget = typeof simulcastTargets.$inferSelect;

export type SimulcastTargetEventType =
  | "simulcast_target.created"
  | "simulcast_target.updated"
  | "simulcast_target.deleted"
  | "simulcast_target.starting"
  | "simulcast_target.live"
  | "simulcast_target.retrying"
  | "simulcast_target.failed"
  | "simulcast_target.idle";

/** The webhook each status sends when a target enters it. */
export const SIMULCAST_STATUS_EVENTS: Record<SimulcastTargetStatus, SimulcastTargetEventType> = {
  idle: "simulcast_target.idle",
  starting: "simulcast_target.starting",
  live: "simulcast_target.live",
  retrying: "simulcast_target.retrying",
  failed: "simulcast_target.failed",
};

/**
 * Emit a simulcast target event with the target as given. Like the live
 * stream events, a failure to record it is logged rather than failing the
 * change that already happened.
 */
export async function emitSimulcastTargetEvent(type: SimulcastTargetEventType, target: SimulcastTarget): Promise<void> {
  const [, error] = await tryCatch(emitEvent(target.orgId, type, presentSimulcastTarget(target)));
  if (error) console.error("[webhooks] Could not emit %s for %s", type, target.id, error);
}
