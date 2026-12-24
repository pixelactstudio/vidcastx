import { describe, expect, it } from "vitest";

import { MachineApiError } from "@vidcastx/m2m";

import { isSupersededReport } from "./superseded";

describe("isSupersededReport", () => {
  it("is true when the API says the video is no longer being processed (409)", () => {
    expect(isSupersededReport(new MachineApiError("/x", 409, "conflict"))).toBe(true);
  });

  it("is true when the video no longer exists (404)", () => {
    expect(isSupersededReport(new MachineApiError("/x", 404, "gone"))).toBe(true);
  });

  it("is false for other API failures, which BullMQ should retry", () => {
    expect(isSupersededReport(new MachineApiError("/x", 500, "boom"))).toBe(false);
    expect(isSupersededReport(new MachineApiError("/x", 403, "nope"))).toBe(false);
  });

  it("is false for anything that is not an API error", () => {
    expect(isSupersededReport(new Error("409 in the message only"))).toBe(false);
    expect(isSupersededReport("409")).toBe(false);
  });
});
