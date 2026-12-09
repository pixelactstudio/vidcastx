import { rm } from "node:fs/promises";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";

import { createMediaFixture } from "@vidcastx/testing/media";

import { probeVideo } from "./probe";

vi.setConfig({ testTimeout: 120_000 });

const scratch: string[] = [];

afterAll(async () => {
  await Promise.all(scratch.map((directory) => rm(directory, { recursive: true, force: true })));
});

async function clip(options: Parameters<typeof createMediaFixture>[0]): Promise<string> {
  const file = await createMediaFixture(options);
  scratch.push(path.dirname(file));
  return file;
}

describe("probeVideo", () => {
  it("reads the height, frame rate, duration and audio of a real file", async () => {
    const file = await clip({ width: 320, height: 240, frameRate: 25, durationSeconds: 2, audio: true });

    const result = await probeVideo(file);

    expect(result).toMatchObject({ height: 240, fps: 25, hasAudio: true });
    expect(result.duration).toBeCloseTo(2, 0);
  });

  it("reports a silent file as having no audio and passes input options to ffprobe", async () => {
    const file = await clip({ width: 160, height: 120, audio: false });

    expect(await probeVideo(file, ["-probesize", "5000000"])).toMatchObject({ height: 120, hasAudio: false });
  });

  it("rejects when ffprobe cannot read the input", async () => {
    await expect(probeVideo(path.join(path.dirname(await clip({})), "missing.mp4"))).rejects.toThrow(
      "ffprobe failed to read video metadata",
    );
  });
});
