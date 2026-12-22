import { describe, expect, it } from "vitest";

import { limitState } from "#app/lib/limit-state";

describe("limitState", () => {
  it("warns from 80% of the limit", () => {
    expect(limitState(79, 100)).toBe("ok");
    expect(limitState(80, 100)).toBe("near");
    expect(limitState(100, 100)).toBe("reached");
    expect(limitState(130, 100)).toBe("reached");
  });

  it("treats a limit of 0 as reached and no limit as fine", () => {
    expect(limitState(0, 0)).toBe("reached");
    expect(limitState(1_000_000, null)).toBe("ok");
  });
});
