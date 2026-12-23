import { describe, expect, it } from "vitest";

import { deliveryBadge, responseSummary } from "./delivery-status";

describe("deliveryBadge", () => {
  it("names the response code and what became of the delivery", () => {
    expect(deliveryBadge({ status: "succeeded", attemptCount: 1, lastResponseCode: 200 }).label).toBe(
      "200 · Delivered",
    );
    expect(deliveryBadge({ status: "succeeded", attemptCount: 2, lastResponseCode: 200 }).label).toBe(
      "200 · after retry",
    );
    expect(deliveryBadge({ status: "pending", attemptCount: 3, lastResponseCode: 500 }).label).toBe("500 · Retrying");
    expect(deliveryBadge({ status: "pending", attemptCount: 0, lastResponseCode: null }).label).toBe("Pending");
    expect(deliveryBadge({ status: "failed", attemptCount: 31, lastResponseCode: null }).label).toBe("Failed");
  });
});

describe("responseSummary", () => {
  it("adds the reason phrase and how long the request took", () => {
    expect(responseSummary(500, 1240)).toBe("500 Internal Server Error · 1.2 s");
    expect(responseSummary(200, 182)).toBe("200 OK · 182 ms");
    expect(responseSummary(418, null)).toBe("418");
    expect(responseSummary(null, 10_000)).toBe("No response · 10.0 s");
  });
});
