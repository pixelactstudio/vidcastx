import { describe, expect, it } from "vitest";

import {
  ApiError,
  errorMessage,
  failureReason,
  messageFromErrorValue,
  unwrap,
  unwrapAuth,
} from "#app/lib/api-error";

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

  it("keeps the API's code for the reason, when it gave one", () => {
    const refused = { data: null, error: { status: 403, value: { error: "No", code: "full_library_required" } } };
    expect(() => unwrap(refused)).toThrow(expect.objectContaining({ code: "full_library_required" }));
    const plain = { data: null, error: { status: 403, value: { error: "No" } } };
    expect(() => unwrap(plain)).toThrow(expect.objectContaining({ code: null }));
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

describe("unwrapAuth", () => {
  it("returns the data of a successful Better-Auth call", () => {
    expect(unwrapAuth({ data: [1, 2], error: null })).toEqual([1, 2]);
  });

  it("throws an ApiError with the status and the Better-Auth message", () => {
    const failed = { data: null, error: { status: 403, message: "You are not allowed to invite members" } };
    expect(() => unwrapAuth(failed)).toThrow(ApiError);
    expect(() => unwrapAuth(failed)).toThrow("You are not allowed to invite members");
  });

  it("falls back to a generic message", () => {
    expect(() => unwrapAuth({ data: null, error: {} })).toThrow("Something went wrong");
  });

  it("throws when there is neither data nor an error", () => {
    expect(() => unwrapAuth({ data: null, error: null })).toThrow("empty response");
  });
});

describe("failureReason", () => {
  it("says the API's reason as a sentence", () => {
    expect(failureReason(new ApiError(403, "Forbidden"))).toBe("Forbidden.");
    expect(failureReason(new ApiError(503, "Storage is down."))).toBe("Storage is down.");
  });

  it("says the server did not answer when there is no reason", () => {
    for (const error of [new ApiError(500, "Internal server error"), new TypeError("Failed to fetch")]) {
      expect(failureReason(error)).toBe("The server did not answer.");
    }
  });
});
