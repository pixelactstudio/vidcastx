import { planDispatch } from "@server/modules/internal/dispatcher";
import { effectiveLimits, NO_OVERRIDES, overridesOf } from "@server/modules/v1/organization-limits/service";
import { describe, expect, it } from "vitest";

const INSTANCE = {
  maxConcurrentTranscodes: 2,
  maxLiveStreams: 10,
  liveDvrMaxSeconds: 14_400,
  maxSimulcastTargets: 5,
  maxUploadBytes: 1000,
  maxStorageBytes: 0,
  maxEncodedMinutesPerMonth: 600,
  maxLiveHoursPerMonth: 100,
};

describe("effectiveLimits", () => {
  it("uses the instance's values where the organization has no override", () => {
    expect(effectiveLimits(NO_OVERRIDES, INSTANCE)).toEqual(INSTANCE);
  });

  it("takes each override, including a 0 DVR limit that turns DVR off", () => {
    const overrides = { ...NO_OVERRIDES, maxConcurrentTranscodes: 8, liveDvrMaxSeconds: 0, maxSimulcastTargets: 12 };
    expect(effectiveLimits(overrides, INSTANCE)).toEqual({
      ...INSTANCE,
      maxConcurrentTranscodes: 8,
      liveDvrMaxSeconds: 0,
      maxSimulcastTargets: 12,
    });
  });

  it("takes a quota of 0 as an override: no quota for that organization", () => {
    const overrides = { ...NO_OVERRIDES, maxStorageBytes: 5000, maxEncodedMinutesPerMonth: 0 };
    expect(effectiveLimits(overrides, INSTANCE)).toMatchObject({ maxStorageBytes: 5000, maxEncodedMinutesPerMonth: 0 });
  });

  it("reads no overrides from a missing row", () => {
    expect(overridesOf(undefined)).toEqual(NO_OVERRIDES);
  });
});

function at(minutesAgo: number): Date {
  return new Date(Date.UTC(2026, 11, 11, 12) - minutesAgo * 60_000);
}

function queued(id: string, orgId: string, minutesAgo: number) {
  return { id, orgId, createdAt: at(minutesAgo) };
}

describe("planDispatch with a limit per organization", () => {
  it("gives an organization with a raised limit more slots than the others", () => {
    const videos = [
      queued("a1", "a", 50),
      queued("a2", "a", 40),
      queued("a3", "a", 30),
      queued("b1", "b", 45),
      queued("b2", "b", 35),
    ];
    const plan = planDispatch(videos, new Map(), (orgId) => (orgId === "a" ? 3 : 1));
    expect(plan.map((video) => video.id)).toEqual(["a1", "b1", "a2", "a3"]);
  });
});
