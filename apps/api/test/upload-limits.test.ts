import { formatBytes, refuseDeclaredSize, uploadSettings } from "@server/modules/v1/videos/upload-limits";
import { describe, expect, it } from "vitest";

describe("formatBytes", () => {
  it.each([
    [512, "512 bytes"],
    [1024 * 1024, "1 MiB"],
    [20 * 1024 ** 3, "20 GiB"],
    [1.5 * 1024 ** 3, "1.5 GiB"],
  ])("formats %d as %s", (bytes, expected) => {
    expect(formatBytes(bytes)).toBe(expected);
  });
});

describe("refuseDeclaredSize", () => {
  it("accepts an undeclared size and one at the limit, and refuses one over it", () => {
    expect(refuseDeclaredSize(undefined)).toBeNull();
    expect(refuseDeclaredSize(uploadSettings.maxBytes)).toBeNull();
    expect(refuseDeclaredSize(uploadSettings.maxBytes + 1)).toMatchObject({ code: 413 });
  });
});
