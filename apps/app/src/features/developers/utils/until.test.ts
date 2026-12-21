import { describe, expect, it } from "vitest";

import { formatUntil } from "./until";

const NOW = Date.UTC(2026, 11, 22, 12);

describe("formatUntil", () => {
  it("counts in minutes, then hours, then days", () => {
    expect(formatUntil(new Date(NOW + 59 * 60_000), NOW)).toBe("in 59 min");
    expect(formatUntil(new Date(NOW + 3 * 3_600_000), NOW)).toBe("in 3 h");
    expect(formatUntil(new Date(NOW + 86_400_000), NOW)).toBe("in 1 day");
    expect(formatUntil(new Date(NOW + 3 * 86_400_000), NOW)).toBe("in 3 days");
  });

  it("never says zero", () => {
    expect(formatUntil(new Date(NOW + 1000), NOW)).toBe("in 1 min");
  });
});
