import { describe, expect, it } from "vitest";

import { ApiError, errorMessage, messageFromErrorValue, unwrap } from "#app/lib/api-error";

describe("messageFromErrorValue", () => {
  it("reads the API error shape", () => {
    expect(messageFromErrorValue({ error: "Video not found" })).toBe("Video not found");
  });

  it("reads a plain string body", () => {
    expect(messageFromErrorValue("nope")).toBe("nope");
  });

  it("reads a validation failure", () => {
    expect(messageFromErrorValue({ type: "validation", message: "Expected string" })).toBe("Expected string");
  });

  it("falls back for anything else", () => {
    expect(messageFromErrorValue(null)).toBe("Something went wrong");
    expect(messageFromErrorValue({ foo: 1 }, "Custom")).toBe("Custom");
  });
});

describe("unwrap", () => {
  it("returns the data of a successful response", () => {
    expect(unwrap({ data: { id: "vid_1" }, error: null })).toEqual({ id: "vid_1" });
  });

  it("throws an ApiError carrying the status and message", () => {
    const failed = { data: null, error: { status: 404, value: { error: "Video not found" } } };
    expect(() => unwrap(failed)).toThrow(ApiError);
    expect(() => unwrap(failed)).toThrow("Video not found");
  });

  it("throws when there is neither data nor an error", () => {
    expect(() => unwrap({ data: null, error: null })).toThrow("empty response");
  });
});

describe("errorMessage", () => {
  it("uses an Error's message", () => {
    expect(errorMessage(new Error("boom"))).toBe("boom");
  });

  it("falls back for non-errors", () => {
    expect(errorMessage("x", "fallback")).toBe("fallback");
  });
});
