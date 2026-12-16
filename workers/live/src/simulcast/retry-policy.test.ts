import { describe, expect, it } from "vitest";

import { retryDecision, SIMULCAST_RETRY_POLICY } from "./retry-policy";

/** Drops in a row, each after `ranMs`: the decisions the forwarder takes. */
function dropsInARow(count: number, ranMs: number) {
  const decisions = [];
  let failures = 0;
  for (let drop = 0; drop < count; drop++) {
    const decision = retryDecision(failures, ranMs, SIMULCAST_RETRY_POLICY);
    decisions.push(decision);
    failures = decision.failures;
  }
  return decisions;
}

describe("retryDecision", () => {
  it("waits 2 s after the first drop, doubling up to a minute", () => {
    const delays = dropsInARow(7, 100).map((decision) => (decision.giveUp ? null : decision.delayMs));
    expect(delays).toEqual([2000, 4000, 8000, 16_000, 32_000, 60_000, 60_000]);
  });

  it("gives up on the 8th failure in a row", () => {
    const decisions = dropsInARow(8, 100);
    expect(decisions.slice(0, 7).every((decision) => !decision.giveUp)).toBe(true);
    expect(decisions[7]).toEqual({ giveUp: true, failures: 8 });
  });

  it("starts the count again after a connection that held for 30 s", () => {
    expect(retryDecision(6, 30_000, SIMULCAST_RETRY_POLICY)).toEqual({ giveUp: false, failures: 1, delayMs: 2000 });
  });

  it("keeps counting after a connection that dropped sooner", () => {
    expect(retryDecision(6, 29_999, SIMULCAST_RETRY_POLICY)).toEqual({ giveUp: false, failures: 7, delayMs: 60_000 });
  });

  it("follows the policy it is given", () => {
    const policy = { maxFailures: 2, baseDelayMs: 10, maxDelayMs: 15, stableAfterMs: 1000 };
    expect(retryDecision(0, 0, policy)).toEqual({ giveUp: false, failures: 1, delayMs: 10 });
    expect(retryDecision(1, 0, policy)).toEqual({ giveUp: true, failures: 2 });
  });
});
