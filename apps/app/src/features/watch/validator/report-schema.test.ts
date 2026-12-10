import { describe, expect, it } from "vitest";

import { reportBody, ReportSchema } from "./report-schema";

describe("ReportSchema", () => {
  it("takes an empty email or a valid one", () => {
    expect(ReportSchema.safeParse({ reason: "spam", details: "", email: "" }).success).toBe(true);
    expect(ReportSchema.safeParse({ reason: "spam", details: "", email: "viewer@example.test" }).success).toBe(true);
    expect(ReportSchema.safeParse({ reason: "spam", details: "", email: "nope" }).success).toBe(false);
  });

  it("refuses a reason the API does not know", () => {
    expect(ReportSchema.safeParse({ reason: "boring", details: "", email: "" }).success).toBe(false);
  });
});

describe("reportBody", () => {
  it("leaves out empty optional fields and trims the rest", () => {
    expect(reportBody({ reason: "other", details: "  ", email: "" })).toEqual({ reason: "other" });
    expect(reportBody({ reason: "privacy", details: " My face ", email: " me@example.test " })).toEqual({
      reason: "privacy",
      details: "My face",
      email: "me@example.test",
    });
  });
});
