/** The share of a limit from which the app warns that it is near. */
const NEAR_SHARE = 0.8;

export type LimitState = "ok" | "near" | "reached";

/** Whether usage is near (from 80%) or at its limit; without a limit (null) it is always fine. */
export function limitState(used: number, limit: number | null): LimitState {
  if (limit === null) return "ok";
  if (used >= limit) return "reached";
  return used >= limit * NEAR_SHARE ? "near" : "ok";
}
