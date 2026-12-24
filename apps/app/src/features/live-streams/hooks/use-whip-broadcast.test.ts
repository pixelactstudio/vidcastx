import { describe, expect, it } from "vitest";

import { broadcastErrorMessage } from "#app/features/live-streams/hooks/use-whip-broadcast";
import { WhipError } from "#app/features/live-streams/lib/whip";

describe("broadcastErrorMessage", () => {
  it("explains capture failures", () => {
    expect(broadcastErrorMessage(new DOMException("denied", "NotAllowedError"))).toMatch(/not allowed/);
    expect(broadcastErrorMessage(new DOMException("none", "NotFoundError"))).toMatch(/No camera/);
    expect(broadcastErrorMessage(new DOMException("busy", "NotReadableError"))).toMatch(/in use/);
    expect(broadcastErrorMessage(new DOMException("odd", "AbortError"))).toBe("odd");
  });

  it("explains refusals by the live server", () => {
    expect(broadcastErrorMessage(new WhipError(401, "authentication error"))).toMatch(/refused the publish token/);
    expect(broadcastErrorMessage(new WhipError(400, "invalid SDP"))).toBe(
      "The live server refused the stream (400): invalid SDP",
    );
  });

  it("explains an unreachable server and passes other messages through", () => {
    expect(broadcastErrorMessage(new TypeError("Failed to fetch"))).toMatch(/Could not reach the live server/);
    expect(broadcastErrorMessage(new Error("The live stream is disabled"))).toBe("The live stream is disabled");
    expect(broadcastErrorMessage("nope")).toBe("Something went wrong");
  });
});
