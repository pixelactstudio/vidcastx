import type { LiveStreamStatus } from "@vidcastx/database/schema/live-stream-schema";

/**
 * The live stream state machine. Ingest (L2) and the live worker (L3) move a
 * stream through it; the API's `disable`, `enable` and `complete` routes do too.
 *
 * ```
 *  idle ──encoder connects──▶ connected ──first segments──▶ active
 *   ▲                            │  ▲                         │
 *   │                   encoder  │  │ encoder back            │ encoder
 *   │                     drops  ▼  │ (same session)          │ drops
 *   └──window over / complete── disconnected ◀────────────────┘
 *
 *  any state ──disable──▶ disabled ──enable──▶ idle
 * ```
 *
 * `connected` and `active` go straight to `idle` when the encoder leaves and
 * the reconnect window is 0, or on `complete`.
 */
export const LIVE_STREAM_TRANSITIONS = {
  idle: ["connected", "disabled"],
  connected: ["active", "disconnected", "idle", "disabled"],
  active: ["disconnected", "idle", "disabled"],
  disconnected: ["connected", "idle", "disabled"],
  disabled: ["idle"],
} as const satisfies Record<LiveStreamStatus, readonly LiveStreamStatus[]>;

/** States in which a stream has an open session: an encoder is, or was just, publishing. */
export const LIVE_STATUSES = ["connected", "active", "disconnected"] as const satisfies readonly LiveStreamStatus[];

export function isLive(status: LiveStreamStatus): boolean {
  return (LIVE_STATUSES as readonly LiveStreamStatus[]).includes(status);
}

export function canTransition(from: LiveStreamStatus, to: LiveStreamStatus): boolean {
  return (LIVE_STREAM_TRANSITIONS[from] as readonly LiveStreamStatus[]).includes(to);
}

/**
 * What a transition does to the stream's sessions: going live from `idle`
 * opens one, leaving the live states for `idle` or `disabled` closes it, and
 * everything else (including a reconnect from `disconnected`) keeps it.
 */
export function sessionEffect(from: LiveStreamStatus, to: LiveStreamStatus): "open" | "close" | "none" {
  if (from === "idle" && to === "connected") return "open";
  if (isLive(from) && (to === "idle" || to === "disabled")) return "close";
  return "none";
}
