import { describe, expect, it } from "vitest";

import { deleteFolder, objectExists, putObject } from "@vidcastx/storage";

const CONCURRENCY = 100;

/** Write many objects, a few dozen at a time. */
async function putMany(keys: string[]): Promise<void> {
  for (let start = 0; start < keys.length; start += CONCURRENCY) {
    await Promise.all(keys.slice(start, start + CONCURRENCY).map((key) => putObject(key, "x", "text/plain")));
  }
}

describe("deleteFolder", () => {
  it("removes every object under the prefix, nested ones included", async () => {
    await putMany(["org/vid_1/master.m3u8", "org/vid_1/720p/seg-0.ts", "org/vid_1/720p/seg-1.ts"]);

    await deleteFolder("org/vid_1/");

    expect(await objectExists("org/vid_1/master.m3u8")).toBe(false);
    expect(await objectExists("org/vid_1/720p/seg-0.ts")).toBe(false);
    expect(await objectExists("org/vid_1/720p/seg-1.ts")).toBe(false);
  });

  it("leaves objects outside the prefix alone", async () => {
    await putMany(["org/vid_2/a.ts", "org/vid_20/a.ts", "org/other/a.ts"]);

    await deleteFolder("org/vid_2/");

    expect(await objectExists("org/vid_2/a.ts")).toBe(false);
    expect(await objectExists("org/vid_20/a.ts")).toBe(true);
    expect(await objectExists("org/other/a.ts")).toBe(true);
  });

  it("does nothing for a prefix with no objects", async () => {
    await putMany(["org/vid_3/a.ts"]);

    await expect(deleteFolder("org/nothing-here/")).resolves.toBeUndefined();

    expect(await objectExists("org/vid_3/a.ts")).toBe(true);
  });

  it("empties a folder larger than one listing page (1000 objects)", async () => {
    const keys = Array.from({ length: 1005 }, (_, index) => `big/vid_4/seg-${String(index)}.ts`);
    await putMany([...keys, "big/vid_5/keep.ts"]);

    await deleteFolder("big/vid_4/");

    expect(await objectExists("big/vid_4/seg-0.ts")).toBe(false);
    expect(await objectExists("big/vid_4/seg-1004.ts")).toBe(false);
    expect(await objectExists("big/vid_5/keep.ts")).toBe(true);
  }, 180_000);
});
