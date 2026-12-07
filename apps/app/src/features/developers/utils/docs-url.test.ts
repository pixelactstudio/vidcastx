import { describe, expect, it } from "vitest";

import { API_REFERENCE_PATH, apiReferenceUrl } from "./docs-url";

describe("apiReferenceUrl", () => {
  it("is null when no docs site is configured", () => {
    expect(apiReferenceUrl(undefined)).toBeNull();
  });

  it("joins the docs origin and the API reference path", () => {
    expect(apiReferenceUrl("http://localhost:4002")).toBe(`http://localhost:4002${API_REFERENCE_PATH}`);
  });

  it("ignores trailing slashes on the docs address", () => {
    expect(apiReferenceUrl("https://docs.example.com/")).toBe(`https://docs.example.com${API_REFERENCE_PATH}`);
    expect(apiReferenceUrl("https://docs.example.com///")).toBe(`https://docs.example.com${API_REFERENCE_PATH}`);
  });

  it("keeps a path prefix the docs are served under", () => {
    expect(apiReferenceUrl("https://example.com/vidcastx")).toBe(`https://example.com/vidcastx${API_REFERENCE_PATH}`);
  });
});
