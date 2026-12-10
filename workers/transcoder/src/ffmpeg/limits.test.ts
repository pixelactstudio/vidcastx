import { describe, expect, it } from "vitest";

import { limitsFor, runBudgetMs } from "./limits";

describe("runBudgetMs (TX-02)", () => {
  it("is the duration times the factor, plus a 30 minute margin", () => {
    expect(runBudgetMs(60, 10)).toBe(600_000 + 30 * 60 * 1000);
  });

  it("is unset when the duration is unknown, leaving only the stall timeout", () => {
    expect(runBudgetMs(0, 10)).toBeUndefined();
    expect(runBudgetMs(Number.NaN, 10)).toBeUndefined();
  });
});

describe("limitsFor", () => {
  it("uses the operator's stall timeout and factor", () => {
    expect(limitsFor(10, { stallTimeoutSeconds: 30, timeoutFactor: 2 })).toEqual({
      timeoutMs: 20_000 + 30 * 60 * 1000,
      stallTimeoutMs: 30_000,
    });
  });

  it("defaults to a 10 minute stall timeout", () => {
    expect(limitsFor(0)).toEqual({ timeoutMs: undefined, stallTimeoutMs: 600_000 });
  });
});
