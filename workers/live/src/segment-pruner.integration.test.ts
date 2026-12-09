import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { pruneSegments } from "./segment-pruner";

let directory = "";

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "live-prune-"));
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

function segment(rendition: string, n: number): string {
  return `lss_1_${rendition}_${String(n).padStart(5, "0")}.ts`;
}

async function writeSegments(rendition: string, from: number, to: number): Promise<void> {
  for (let n = from; n <= to; n++) await writeFile(path.join(directory, segment(rendition, n)), "x");
}

async function writePlaylist(rendition: string, from: number, to: number): Promise<void> {
  const lines = ["#EXTM3U", "#EXT-X-TARGETDURATION:2", `#EXT-X-MEDIA-SEQUENCE:${String(from)}`];
  for (let n = from; n <= to; n++) lines.push("#EXTINF:2.000000,", segment(rendition, n));
  await writeFile(path.join(directory, `${rendition}.m3u8`), `${lines.join("\n")}\n`);
}

async function segmentsOnDisk(rendition: string): Promise<number[]> {
  const names = await readdir(directory);
  return names
    .flatMap((name) => {
      const match = new RegExp(`^lss_1_${rendition}_(\\d+)\\.ts$`).exec(name);
      return match?.[1] === undefined ? [] : [Number(match[1])];
    })
    .toSorted((a, b) => a - b);
}

describe("pruning a session folder", () => {
  it("deletes what FFmpeg left behind the window, keeping the window and the margin behind it", async () => {
    // A 30 segment DVR window (60 s) at segments 100–129, with 0–99 still on disk after a crash.
    await writeSegments("720p", 0, 129);
    await writePlaylist("720p", 100, 129);
    await writeSegments("480p", 0, 129);
    await writePlaylist("480p", 100, 129);
    await writeFile(path.join(directory, "index.m3u8"), "#EXTM3U\n");

    const deleted = await pruneSegments(directory, "lss_1", ["720p", "480p"]);

    expect(deleted).toBe(2 * 95);
    const expected = Array.from({ length: 35 }, (_, i) => 95 + i);
    expect(await segmentsOnDisk("720p")).toEqual(expected);
    expect(await segmentsOnDisk("480p")).toEqual(expected);
    expect((await readdir(directory)).filter((name) => name.endsWith(".m3u8")).toSorted()).toEqual([
      "480p.m3u8",
      "720p.m3u8",
      "index.m3u8",
    ]);
  });

  it("keeps the disk bounded as the window slides", async () => {
    // A 10 segment window, sliding one segment at a time for 50 segments; FFmpeg deletes nothing.
    for (let newest = 0; newest < 50; newest++) {
      await writeSegments("source", newest, newest);
      await writePlaylist("source", Math.max(0, newest - 9), newest);
      await pruneSegments(directory, "lss_1", ["source"]);
      expect((await segmentsOnDisk("source")).length).toBeLessThanOrEqual(10 + 5);
    }
    expect(await segmentsOnDisk("source")).toEqual(Array.from({ length: 15 }, (_, i) => 35 + i));
  });

  it("leaves a folder whose playlists are not written yet alone", async () => {
    await writeSegments("720p", 0, 2);

    expect(await pruneSegments(directory, "lss_1", ["720p"])).toBe(0);
    expect(await segmentsOnDisk("720p")).toEqual([0, 1, 2]);
  });

  it("is not thrown off by a segment deleted while it runs", async () => {
    await writeSegments("720p", 0, 20);
    await writePlaylist("720p", 15, 20);
    // Gone before the pruner gets to it, as when FFmpeg deletes it first.
    await rm(path.join(directory, segment("720p", 3)));

    expect(await pruneSegments(directory, "lss_1", ["720p"])).toBe(9);
    expect(await segmentsOnDisk("720p")).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
  });
});
