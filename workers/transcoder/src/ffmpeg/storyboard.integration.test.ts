import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";

import { createMediaFixture } from "@vidcastx/testing/media";

import { generateStoryboard, STORYBOARD_VTT_NAME } from "./storyboard";

vi.setConfig({ testTimeout: 120_000 });

const scratch: string[] = [];

afterAll(async () => {
  await Promise.all(scratch.map((directory) => rm(directory, { recursive: true, force: true })));
});

async function workDir(): Promise<string> {
  const directory = await mkdtemp(path.join(tmpdir(), "vidcastx-storyboard-test-"));
  scratch.push(directory);
  return directory;
}

describe("generateStoryboard", () => {
  it("drops the frames FFmpeg extracts past the duration it was given", async () => {
    // A 6 second clip yields about three frames at one per 2 seconds; a 2 second duration needs one.
    const input = await createMediaFixture({ width: 320, height: 180, durationSeconds: 6, audio: false });
    scratch.push(path.dirname(input));
    const directory = await workDir();

    const result = await generateStoryboard(input, directory, 2);

    expect(await readdir(path.join(directory, "frames"))).toHaveLength(1);
    expect(result.files.map((file) => file.name)).toEqual(["sheet-0.jpg", STORYBOARD_VTT_NAME]);
    const vtt = await readFile(path.join(result.directory, STORYBOARD_VTT_NAME), "utf8");
    expect(vtt).toContain("00:00:00.000 --> 00:00:02.000");
    expect(vtt).toContain("sheet-0.jpg#xywh=0,0,160,90");
  });
});
