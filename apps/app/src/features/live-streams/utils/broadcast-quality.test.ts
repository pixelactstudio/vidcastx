import { describe, expect, it } from "vitest";

import { DEFAULT_BROADCAST_QUALITY, uploadVerdict } from "#app/features/live-streams/utils/broadcast-quality";

describe("uploadVerdict", () => {
  it("asks for half as much again as the video's bitrate", () => {
    expect(uploadVerdict(14_200_000, DEFAULT_BROADCAST_QUALITY)).toEqual({
      enough: true,
      text: "14.2 Mb/s · enough for 720p",
    });
    expect(uploadVerdict(3_000_000, DEFAULT_BROADCAST_QUALITY).enough).toBe(false);
  });
});
