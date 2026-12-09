import { describe, expect, it } from "vitest";

import { DEFAULT_RESTART_POLICY, failuresAfterRun, restartDelayMs } from "./restart-policy";

describe("restartDelayMs", () => {
  it("doubles from one second and stops at the cap", () => {
    expect([1, 2, 3, 4, 5, 6].map((n) => restartDelayMs(n, DEFAULT_RESTART_POLICY))).toEqual([
      1000, 2000, 4000, 8000, 15_000, 15_000,
    ]);
  });

  it("treats a zero count like the first failure", () => {
    expect(restartDelayMs(0, DEFAULT_RESTART_POLICY)).toBe(1000);
  });
});

describe("failuresAfterRun", () => {
  it("counts quick failures in a row", () => {
    expect(failuresAfterRun(0, 500, DEFAULT_RESTART_POLICY)).toBe(1);
    expect(failuresAfterRun(3, 29_999, DEFAULT_RESTART_POLICY)).toBe(4);
  });

  it("starts over after a run that lasted 30 s", () => {
    expect(failuresAfterRun(4, 30_000, DEFAULT_RESTART_POLICY)).toBe(1);
  });
});
