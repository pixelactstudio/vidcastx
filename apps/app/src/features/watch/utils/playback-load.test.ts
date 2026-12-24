import { describe, expect, it } from "vitest";

import { failureForStatus, gatedFailure, isGateFailure } from "#app/features/watch/utils/playback-load";

describe("failureForStatus", () => {
  it("maps what the API answers to what the viewer should read", () => {
    expect(failureForStatus(404)).toBe("not-found");
    expect(failureForStatus(401)).toBe("needs-token");
    expect(failureForStatus(403)).toBe("bad-token");
  });

  it("tells a video being processed from one that failed", () => {
    expect(failureForStatus(409, { error: "x", code: "not_ready" })).toBe("not-ready");
    expect(failureForStatus(409, { error: "x", code: "failed" })).toBe("failed");
  });

  it("calls everything else unavailable", () => {
    expect(failureForStatus(500)).toBe("unavailable");
    expect(failureForStatus(429)).toBe("unavailable");
    expect(failureForStatus(undefined)).toBe("unavailable");
  });
});

describe("gatedFailure", () => {
  it("asks for the password of a password-protected video without a working token", () => {
    expect(gatedFailure("needs-token", "password", undefined)).toBe("password");
    expect(gatedFailure("bad-token", "password", undefined)).toBe("password");
  });

  it("asks a signed-out viewer of a members-only video to sign in", () => {
    expect(gatedFailure("needs-token", "members", "signed-out")).toBe("sign-in");
  });

  it("tells a signed-in viewer from another organization the video is for members only", () => {
    expect(gatedFailure("needs-token", "members", "not-member")).toBe("members-only");
  });

  it("keeps every other failure as it is", () => {
    expect(gatedFailure("needs-token", "token", undefined)).toBe("needs-token");
    expect(gatedFailure("needs-token", undefined, undefined)).toBe("needs-token");
    expect(gatedFailure("needs-token", "members", undefined)).toBe("needs-token");
    expect(gatedFailure("not-found", "password", undefined)).toBe("not-found");
    expect(gatedFailure("unavailable", "members", "signed-out")).toBe("unavailable");
  });
});

describe("isGateFailure", () => {
  it("is true for the failures a viewer can get past", () => {
    expect(isGateFailure("password")).toBe(true);
    expect(isGateFailure("sign-in")).toBe(true);
    expect(isGateFailure("members-only")).toBe(false);
    expect(isGateFailure("needs-token")).toBe(false);
  });
});
