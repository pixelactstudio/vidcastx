import { describe, expect, it } from "vitest";

import { WEBHOOK_EVENT_TYPES } from "#app/features/developers/constants/webhook-events";
import { ApiError } from "#app/lib/api-error";

import { coveredEvents, displayUrl, endpointStatus, urlProblem } from "./endpoint";

describe("an endpoint", () => {
  it("is titled by its address without the scheme", () => {
    expect(displayUrl("https://app.example.com/hooks")).toBe("app.example.com/hooks");
  });

  it("is off, failing or fine", () => {
    expect(endpointStatus({ enabled: false, failingSince: "2026-12-06T00:00:00Z" })).toBe("Disabled");
    expect(endpointStatus({ enabled: true, failingSince: "2026-12-06T00:00:00Z" })).toBe("Failing");
    expect(endpointStatus({ enabled: true, failingSince: null })).toBe("Enabled");
  });

  it("counts the events its filters let through", () => {
    expect(coveredEvents([])).toBe(WEBHOOK_EVENT_TYPES);
    expect(coveredEvents(["video.captions.*", "video.ready"])).toEqual([
      "video.ready",
      "video.captions.ready",
      "video.captions.deleted",
    ]);
  });
});

describe("urlProblem", () => {
  it("turns the API's refusal of an address into the field's sentence", () => {
    const privateAddress = new ApiError(400, "URL must not point to a private, loopback or link-local address");
    expect(urlProblem(privateAddress)).toBe(
      "The address must be public. This one points into a private network.",
    );
    expect(urlProblem(new ApiError(400, "URL host could not be resolved"))).toBe("URL host could not be resolved.");
  });

  it("leaves every other failure to the toast", () => {
    expect(urlProblem(new ApiError(409, "An organization can have at most 20 webhook endpoints"))).toBeNull();
    expect(urlProblem(new Error("URL "))).toBeNull();
  });
});
