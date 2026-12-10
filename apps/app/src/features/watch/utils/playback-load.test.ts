import { describe, expect, it } from "vitest";

import { failureForStatus } from "#app/features/watch/utils/playback-load";

describe("failureForStatus", () => {
  it("maps what the API answers to what the viewer should read", () => {
    expect(failureForStatus(404)).toBe("not-found");
    expect(failureForStatus(401)).toBe("needs-token");
    expect(failureForStatus(403)).toBe("bad-token");
  });

  it("calls everything else unavailable", () => {
    expect(failureForStatus(500)).toBe("unavailable");
    expect(failureForStatus(429)).toBe("unavailable");
    expect(failureForStatus(undefined)).toBe("unavailable");
  });
});
