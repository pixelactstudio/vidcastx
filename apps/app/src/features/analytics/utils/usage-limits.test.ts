import { describe, expect, test } from "vitest";

import { limitNotice, usageLimits } from "#app/features/analytics/utils/usage-limits";

const quotas = {
  storageBytes: 10 * 1024 ** 3,
  encodedMinutesPerMonth: 60,
  encodedSecondsThisMonth: 900,
  liveHoursPerMonth: null,
  liveSecondsThisMonth: 0,
};
const storage = (bytes: number | null) => ({ bytes, measuredOn: null });
const now = new Date("2026-12-08T10:00:00Z");

describe("usageLimits", () => {
  test("says what is used of each limit that is set", () => {
    expect(usageLimits({ quotas, storage: storage(9 * 1024 ** 3) })).toEqual([
      { kind: "storage", label: "Storage", value: "9.0 GB of 10.0 GB", used: 0.9 },
      { kind: "transcoded", label: "Transcoded this month", value: "15 min of 1 h 00 min", used: 0.25 },
    ]);
    const none = { ...quotas, storageBytes: null, encodedMinutesPerMonth: null };
    expect(usageLimits({ quotas: none, storage: storage(null) })).toEqual([]);
  });

  test("warns once a limit is reached, and says until when", () => {
    expect(limitNotice(usageLimits({ quotas, storage: storage(0) }), now)).toBeNull();
    const full = { ...quotas, encodedSecondsThisMonth: 3600 };
    expect(limitNotice(usageLimits({ quotas: full, storage: storage(10 * 1024 ** 3) }), now)).toEqual({
      title: "Both limits are reached",
      text: "New uploads are refused until something is deleted. New videos wait in the queue until January 1. The administrator of this server can raise the limits.",
    });
    expect(limitNotice(usageLimits({ quotas: full, storage: storage(0) }), now)?.title).toBe(
      "The transcoding limit of this month is reached",
    );
  });
});
