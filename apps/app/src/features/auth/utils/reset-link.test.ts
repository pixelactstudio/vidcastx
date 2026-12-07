import { describe, expect, it } from "vitest";

import { resetLinkState, resetPasswordUrl } from "./reset-link";

describe("resetLinkState", () => {
  it("is ready when the link carries a token", () => {
    expect(resetLinkState({ token: "abc123" })).toEqual({ status: "ready", token: "abc123" });
  });

  it("is invalid when the server flagged the token", () => {
    expect(resetLinkState({ error: "INVALID_TOKEN" })).toEqual({ status: "invalid" });
  });

  it("is invalid when there is no token at all", () => {
    expect(resetLinkState({})).toEqual({ status: "invalid" });
    expect(resetLinkState({ token: "" })).toEqual({ status: "invalid" });
  });

  it("prefers the error over a token", () => {
    expect(resetLinkState({ token: "abc", error: "INVALID_TOKEN" })).toEqual({ status: "invalid" });
  });
});

describe("resetPasswordUrl", () => {
  it("points the emailed link at the app's reset page", () => {
    expect(resetPasswordUrl("http://localhost:4000")).toBe("http://localhost:4000/reset-password");
    expect(resetPasswordUrl("https://app.example.com/")).toBe("https://app.example.com/reset-password");
  });
});
