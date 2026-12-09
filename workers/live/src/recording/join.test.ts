import { describe, expect, it } from "vitest";

import { concatList, joinArgs } from "./join";

describe("concatList", () => {
  it("lists the files in order for the concat demuxer, quoting each path", () => {
    expect(concatList(["/r/a.mp4", "/r/it's.mp4"])).toBe("file '/r/a.mp4'\nfile '/r/it'\\''s.mp4'\n");
  });
});

describe("joinArgs", () => {
  it("copies every stream without re-encoding, index first", () => {
    const args = joinArgs("/r/list.txt", "/r/out.mp4");

    expect(args.join(" ")).toContain("-f concat -safe 0 -i /r/list.txt -map 0 -c copy -movflags +faststart");
    expect(args.at(-1)).toBe("/r/out.mp4");
    expect(args).not.toContain("libx264");
  });
});
