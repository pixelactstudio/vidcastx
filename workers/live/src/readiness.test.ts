import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { outputIsPlayable, playlistHasSegments } from "./readiness";

const MEDIA = "#EXTM3U\n#EXT-X-TARGETDURATION:2\n#EXTINF:2.000000,\nlss_1_720p_00000.ts\n";
const EMPTY = "#EXTM3U\n#EXT-X-TARGETDURATION:2\n";

let directory = "";

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "live-readiness-"));
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

describe("playlistHasSegments", () => {
  it("is true once a segment is listed", () => {
    expect(playlistHasSegments(MEDIA)).toBe(true);
    expect(playlistHasSegments(EMPTY)).toBe(false);
  });
});

describe("outputIsPlayable", () => {
  it("is false before FFmpeg wrote anything", async () => {
    expect(await outputIsPlayable(directory, ["720p"])).toBe(false);
  });

  it("is false while a rendition has no segment or no playlist yet", async () => {
    await writeFile(path.join(directory, "index.m3u8"), "#EXTM3U\n");
    await writeFile(path.join(directory, "720p.m3u8"), MEDIA);
    await writeFile(path.join(directory, "480p.m3u8"), EMPTY);

    expect(await outputIsPlayable(directory, ["720p", "480p"])).toBe(false);
    expect(await outputIsPlayable(directory, ["720p", "360p"])).toBe(false);
  });

  it("is true once the master exists and every rendition lists a segment", async () => {
    await writeFile(path.join(directory, "index.m3u8"), "#EXTM3U\n");
    await writeFile(path.join(directory, "720p.m3u8"), MEDIA);
    await writeFile(path.join(directory, "480p.m3u8"), MEDIA);

    expect(await outputIsPlayable(directory, ["720p", "480p"])).toBe(true);
  });

  it("needs the master playlist too", async () => {
    await writeFile(path.join(directory, "source.m3u8"), MEDIA);

    expect(await outputIsPlayable(directory, ["source"])).toBe(false);
  });

  it("fails on a read error other than a missing file", async () => {
    await expect(outputIsPlayable(path.join(directory, "index.m3u8", "nested"), ["x"])).resolves.toBe(false);
    await writeFile(path.join(directory, "index.m3u8"), "#EXTM3U\n");
    await expect(outputIsPlayable(directory, ["index.m3u8/x"])).rejects.toThrow();
  });
});
