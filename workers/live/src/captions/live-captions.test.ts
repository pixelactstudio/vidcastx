import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ExtractAudio } from "./audio";
import type { ChunkReport } from "./live-captions";
import type { TranscribeRequest, Transcriber } from "./stt";
import { CAPTIONS_PLAYLIST, LiveCaptions, playlistChunks } from "./live-captions";

const SESSION = "lss_test";
const START = Date.parse("2026-12-09T10:00:00.000Z");

let directory = "";

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "vidcastx-captions-"));
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

/** What FFmpeg would have written: segments `first`… of 2 s, with program date times. */
async function writeVideoPlaylist(first: number, count: number, options: { discontinuityAt?: number } = {}) {
  const lines = ["#EXTM3U", "#EXT-X-TARGETDURATION:2", `#EXT-X-MEDIA-SEQUENCE:${String(first)}`];
  for (let sequence = first; sequence < first + count; sequence++) {
    if (sequence === options.discontinuityAt) lines.push("#EXT-X-DISCONTINUITY");
    lines.push(
      `#EXT-X-PROGRAM-DATE-TIME:${new Date(START + sequence * 2000).toISOString()}`,
      "#EXTINF:2.000000,",
      `${SESSION}_480p_${String(sequence).padStart(5, "0")}.ts`,
    );
  }
  await writeFile(path.join(directory, "480p.m3u8"), `${lines.join("\n")}\n`);
}

function read(file: string): Promise<string> {
  return readFile(path.join(directory, file), "utf8");
}

function vttFiles(playlist: string): string[] {
  return playlist.split("\n").filter((line) => line.endsWith(".vtt"));
}

interface Harness {
  captions: LiveCaptions;
  reports: ChunkReport[];
  requests: TranscribeRequest[];
  extracted: string[][];
}

function harness(transcribe?: Transcriber, extract?: ExtractAudio, windowSegments?: number): Harness {
  const reports: ChunkReport[] = [];
  const requests: TranscribeRequest[] = [];
  const extracted: string[][] = [];
  const captions = new LiveCaptions({
    directory,
    sessionId: SESSION,
    rendition: "480p",
    language: "en",
    windowSegments,
    pollMs: 60_000,
    now: () => START + 100_000,
    transcribe:
      transcribe ??
      ((request) => {
        requests.push(request);
        return Promise.resolve({ text: `chunk ${String(requests.length)}`, cues: [{ start: 1, end: 2, text: "hi" }] });
      }),
    extract:
      extract ??
      ((files) => {
        extracted.push(files.map((file) => path.basename(file)));
        return Promise.resolve({ audio: Buffer.from("wav"), startPts: 1.4 });
      }),
    onChunk: (report) => reports.push(report),
  });
  return { captions, reports, requests, extracted };
}

describe("LiveCaptions", () => {
  it("publishes an empty playlist at once, then one WebVTT segment per three video segments", async () => {
    const { captions, reports, requests, extracted } = harness();
    await captions.start();
    expect(vttFiles(await read(CAPTIONS_PLAYLIST))).toEqual([]);

    await writeVideoPlaylist(0, 2);
    await captions.tick();
    expect(requests).toHaveLength(0);

    await writeVideoPlaylist(0, 3);
    await captions.tick();
    await writeVideoPlaylist(0, 6);
    await captions.tick();
    await captions.stop();

    expect(extracted).toEqual([
      [`${SESSION}_480p_00000.ts`, `${SESSION}_480p_00001.ts`, `${SESSION}_480p_00002.ts`],
      [`${SESSION}_480p_00003.ts`, `${SESSION}_480p_00004.ts`, `${SESSION}_480p_00005.ts`],
    ]);
    expect(requests.map((r) => [r.language, r.previousText, r.duration])).toEqual([
      ["en", "", 6],
      ["en", "chunk 1", 6],
    ]);

    const playlist = await read(CAPTIONS_PLAYLIST);
    expect(vttFiles(playlist)).toEqual([`${SESSION}_captions_00000.vtt`, `${SESSION}_captions_00003.vtt`]);
    expect(playlist).toContain("#EXT-X-PROGRAM-DATE-TIME:2026-12-09T10:00:06.000Z");
    expect(await read(`${SESSION}_captions_00003.vtt`)).toBe(
      "WEBVTT\nX-TIMESTAMP-MAP=MPEGTS:126000,LOCAL:00:00:00.000\n\n00:00:01.000 --> 00:00:02.000\nhi\n",
    );

    expect(reports[1]).toMatchObject({
      firstSequence: 3,
      lastSequence: 5,
      audioSeconds: 6,
      cues: 1,
      error: null,
      audioEndAt: START + 12_000,
      publishedAt: START + 100_000,
    });
  });

  it("starts at the live edge, not with a backlog", async () => {
    const { captions, extracted } = harness();
    await writeVideoPlaylist(10, 6);
    await captions.tick();
    expect(extracted).toEqual([[`${SESSION}_480p_00013.ts`, `${SESSION}_480p_00014.ts`, `${SESSION}_480p_00015.ts`]]);
  });

  it("closes a chunk at a discontinuity", async () => {
    const { captions, extracted } = harness();
    await writeVideoPlaylist(0, 1);
    await captions.tick();
    await writeVideoPlaylist(0, 5, { discontinuityAt: 2 });
    await captions.tick();
    expect(extracted.map((files) => files.length)).toEqual([2, 3]);
    const playlist = await read(CAPTIONS_PLAYLIST);
    expect(playlist).toContain("#EXTINF:4.000,");
    expect(playlist).toContain("#EXT-X-DISCONTINUITY\n#EXT-X-PROGRAM-DATE-TIME:2026-12-09T10:00:04.000Z");
  });

  it("publishes an empty segment when a chunk fails, and carries on", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    let calls = 0;
    const { captions, reports } = harness(() => {
      calls++;
      if (calls === 1) return Promise.reject(new Error("provider down"));
      return Promise.resolve({ text: "", cues: [] });
    });
    await writeVideoPlaylist(0, 3);
    await captions.tick();
    await writeVideoPlaylist(0, 6);
    await captions.tick();

    expect(reports.map((r) => r.error)).toEqual(["provider down", null]);
    expect(await read(`${SESSION}_captions_00000.vtt`)).toBe("WEBVTT\n");
    expect(vttFiles(await read(CAPTIONS_PLAYLIST))).toHaveLength(2);
  });

  it("keeps a window of four chunks and deletes old files a little later", async () => {
    const { captions } = harness();
    await writeVideoPlaylist(0, 3);
    await captions.tick();
    for (let first = 3; first <= 24; first += 3) {
      await writeVideoPlaylist(first - 3, 6);
      await captions.tick();
    }
    const playlist = await read(CAPTIONS_PLAYLIST);
    expect(vttFiles(playlist)).toHaveLength(4);
    expect(playlist).toContain("#EXT-X-MEDIA-SEQUENCE:5");
    const files = (await readdir(directory)).filter((file) => file.endsWith(".vtt"));
    expect(files).toHaveLength(6);
  });

  it("covers a DVR window, so viewers who seek back keep their captions", async () => {
    // 60 s of DVR: 30 video segments, 10 chunks, plus one for the chunk being written.
    const { captions } = harness(undefined, undefined, 30);
    await writeVideoPlaylist(0, 3);
    await captions.tick();
    for (let first = 3; first <= 45; first += 3) {
      await writeVideoPlaylist(0, first + 3);
      await captions.tick();
    }
    const playlist = await read(CAPTIONS_PLAYLIST);
    expect(vttFiles(playlist)).toHaveLength(11);
    expect(vttFiles(playlist)[0]).toBe(`${SESSION}_captions_00015.vtt`);
    expect(playlist).toContain("#EXT-X-MEDIA-SEQUENCE:5");
    // Files leave the disk two chunks after they leave the playlist, as without DVR.
    const files = (await readdir(directory)).filter((file) => file.endsWith(".vtt"));
    expect(files).toHaveLength(13);
  });

  it("waits for the video playlist to exist", async () => {
    const { captions, requests } = harness();
    await captions.tick();
    expect(requests).toEqual([]);
  });
});

describe("playlistChunks", () => {
  it("lists four chunks for the short window and covers longer DVR windows", () => {
    expect(playlistChunks()).toBe(4);
    expect(playlistChunks(6)).toBe(4);
    expect(playlistChunks(30)).toBe(11);
    // 4 hours of 2 s segments.
    expect(playlistChunks(7200)).toBe(2401);
  });
});
