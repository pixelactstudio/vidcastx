import { describe, expect, it } from "vitest";

import { checkRecordingDisk } from "./disk";

const GIB = 1024 * 1024 * 1024;
const now = new Date("2026-12-09T10:00:00.000Z");

describe("checkRecordingDisk", () => {
  it("is full when less than the minimum is free", async () => {
    const read = () => Promise.resolve({ freeBytes: GIB, totalBytes: 100 * GIB });

    expect(await checkRecordingDisk("/r", 2 * GIB, read, now)).toEqual({
      freeBytes: GIB,
      totalBytes: 100 * GIB,
      minFreeBytes: 2 * GIB,
      full: true,
      checkedAt: "2026-12-09T10:00:00.000Z",
    });
  });

  it("has room at or above the minimum", async () => {
    const read = () => Promise.resolve({ freeBytes: 2 * GIB, totalBytes: 100 * GIB });

    expect((await checkRecordingDisk("/r", 2 * GIB, read, now)).full).toBe(false);
  });
});
